-- =============================================================================
-- Funções de escrita (somente service_role)
--
-- A Edge Function autentica o usuário, carrega tournaments.state, executa o
-- motor de poker (applyAction) e chama commit_tournament_action com o novo
-- estado e os eventos. Esta função grava tudo em UMA transação:
--   idempotência → trava do torneio → versão esperada → sequência →
--   projeções (jogadores, mão) → ação → eventos → snapshot → ajuste.
--
-- Nunca conceda EXECUTE destas funções a anon/authenticated: elas aceitam um
-- estado já calculado e confiam que ele veio do motor no servidor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Criação do torneio
-- -----------------------------------------------------------------------------

create function public.create_tournament(
  p_tournament_id   uuid,
  p_organizer_id    uuid,
  p_state           jsonb,  -- TournamentState inicial (createTournament do motor)
  p_levels          jsonb,  -- [{ smallBlind, bigBlind, durationMinutes }]
  p_join_token_hash text    -- SHA-256 hex do token do QR Code
)
returns void
language plpgsql
-- DEFINER apenas para consultar auth.users (is_anonymous); EXECUTE é restrito
-- ao service_role logo abaixo.
security definer
set search_path = ''
as $$
declare
  v_levels_from_table jsonb;
begin
  if not exists (
    select 1 from auth.users u
    where u.id = p_organizer_id and coalesce(u.is_anonymous, false) = false
  ) then
    raise exception 'O organizador precisa de uma conta autenticada (não anônima).'
      using errcode = 'P0001';
  end if;

  if p_state ->> 'status' is distinct from 'setup'
     or (p_state ->> 'version')::integer is distinct from 0 then
    raise exception 'Estado inicial inválido.' using errcode = 'P0001';
  end if;

  insert into public.tournaments (id, organizer_id, name, status, starting_stack, chip_unit, state)
  values (
    p_tournament_id,
    p_organizer_id,
    p_state -> 'config' ->> 'name',
    'setup',
    (p_state -> 'config' ->> 'startingStack')::bigint,
    (p_state -> 'config' ->> 'chipUnit')::bigint,
    p_state
  );

  insert into public.blind_levels (tournament_id, level_index, small_blind, big_blind, duration_minutes)
  select
    p_tournament_id,
    (l.ordinality - 1)::integer,
    (l.value ->> 'smallBlind')::bigint,
    (l.value ->> 'bigBlind')::bigint,
    (l.value ->> 'durationMinutes')::integer
  from jsonb_array_elements(p_levels) with ordinality as l (value, ordinality);

  -- Os níveis gravados precisam coincidir com os do snapshot do motor.
  select jsonb_agg(
           jsonb_build_object('smallBlind', b.small_blind, 'bigBlind', b.big_blind)
           order by b.level_index)
  into v_levels_from_table
  from public.blind_levels b
  where b.tournament_id = p_tournament_id;

  if v_levels_from_table is distinct from p_state -> 'config' -> 'blindLevels' then
    raise exception 'Níveis de blind divergem do estado do motor.' using errcode = 'P0001';
  end if;

  insert into public.tournament_secrets (tournament_id, join_token_hash)
  values (p_tournament_id, p_join_token_hash);
end;
$$;

-- -----------------------------------------------------------------------------
-- Registro atômico de uma ação
-- -----------------------------------------------------------------------------

create function public.commit_tournament_action(
  p_action_id         uuid,
  p_tournament_id     uuid,
  p_expected_version  integer,
  p_action_type       text,
  p_action_payload    jsonb,
  p_actor_role        public.actor_role,
  p_actor_user_id     uuid,
  p_actor_player_id   uuid,
  p_origin            public.action_origin,
  p_client_created_at timestamptz,
  p_new_state         jsonb,  -- TournamentState após applyAction
  p_events            jsonb,  -- EngineEvent[]
  p_adjustment        jsonb default null  -- { kind, reason, referencesActionId?, handNumber?, details? }
)
returns table (outcome text, committed_sequence bigint, committed_version integer)
language plpgsql
set search_path = ''
as $$
declare
  v_existing   public.tournament_actions%rowtype;
  v_tournament public.tournaments%rowtype;
  v_sequence   bigint;
  v_version    integer;
  v_hand       jsonb;
  v_hand_no    integer;
  v_in_hand    boolean;
begin
  -- 1. Idempotência: reenvio da mesma ação devolve o resultado original.
  select * into v_existing from public.tournament_actions a where a.id = p_action_id;
  if found then
    if v_existing.tournament_id <> p_tournament_id then
      raise exception 'Identificador de ação já usado em outro torneio.' using errcode = 'P0001';
    end if;
    return query select 'duplicate'::text, v_existing.sequence, v_existing.resulting_version;
    return;
  end if;

  -- 2. Serializa as escritas do torneio.
  select * into v_tournament from public.tournaments t where t.id = p_tournament_id for update;
  if not found then
    raise exception 'Torneio não encontrado.' using errcode = 'P0002';
  end if;

  -- Reenvio concorrente pode ter sido gravado enquanto esperávamos a trava.
  select * into v_existing from public.tournament_actions a where a.id = p_action_id;
  if found then
    return query select 'duplicate'::text, v_existing.sequence, v_existing.resulting_version;
    return;
  end if;

  -- 3. Concorrência otimista.
  if v_tournament.version <> p_expected_version then
    return query select 'stale'::text, v_tournament.last_sequence, v_tournament.version;
    return;
  end if;

  if v_tournament.status = 'finished' then
    raise exception 'Torneio encerrado não aceita novas ações.' using errcode = 'P0001';
  end if;

  -- 4. Consistência do snapshot recebido.
  if jsonb_typeof(p_new_state) is distinct from 'object'
     or jsonb_typeof(p_new_state -> 'players') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array' then
    raise exception 'Estado ou eventos malformados.' using errcode = 'P0001';
  end if;

  v_version := (p_new_state ->> 'version')::integer;
  if v_version is distinct from p_expected_version + 1 then
    raise exception 'Versão do snapshot inconsistente: esperado %, recebido %.',
      p_expected_version + 1, v_version using errcode = 'P0001';
  end if;

  -- 5. Autoria: jogador só age pelo participante vinculado a ele.
  if p_actor_role = 'player' and not exists (
    select 1 from public.player_devices d
    where d.player_id = p_actor_player_id
      and d.tournament_id = p_tournament_id
      and d.user_id = p_actor_user_id
  ) then
    raise exception 'Jogador não vinculado a este participante.' using errcode = 'P0001';
  end if;
  if p_actor_role = 'organizer' and p_actor_user_id <> v_tournament.organizer_id then
    raise exception 'Somente o organizador do torneio pode agir como organizador.'
      using errcode = 'P0001';
  end if;
  if p_adjustment is not null and p_actor_role <> 'organizer' then
    raise exception 'Ajustes administrativos são exclusivos do organizador.'
      using errcode = 'P0001';
  end if;

  v_sequence := v_tournament.last_sequence + 1;
  v_hand := p_new_state -> 'hand';
  v_hand_no := case when jsonb_typeof(v_hand) = 'object' then (v_hand ->> 'number')::integer end;
  v_in_hand := p_action_type in (
    'START_HAND', 'AWARD_POTS', 'CHECK', 'CALL', 'FOLD', 'ALL_IN', 'BET', 'RAISE'
  );

  -- 6. Projeção de jogadores (antes da ação, por causa das chaves estrangeiras).
  if exists (
    select 1
    from jsonb_array_elements(p_new_state -> 'players') x
    join public.players p on p.id = (x ->> 'id')::uuid
    where p.tournament_id <> p_tournament_id
  ) then
    raise exception 'Jogador pertence a outro torneio.' using errcode = 'P0001';
  end if;

  delete from public.players p
  where p.tournament_id = p_tournament_id
    and not exists (
      select 1 from jsonb_array_elements(p_new_state -> 'players') x
      where (x ->> 'id')::uuid = p.id
    );

  insert into public.players as p (
    id, tournament_id, seat_index, display_name, stack, status, finish_position, eliminated_in_hand
  )
  select
    (x.value ->> 'id')::uuid,
    p_tournament_id,
    (x.ordinality - 1)::integer,
    x.value ->> 'name',
    (x.value ->> 'stack')::bigint,
    (x.value ->> 'status')::public.player_status,
    (x.value ->> 'finishPosition')::integer,
    (x.value ->> 'eliminatedInHand')::integer
  from jsonb_array_elements(p_new_state -> 'players') with ordinality as x (value, ordinality)
  on conflict (id) do update set
    seat_index         = excluded.seat_index,
    display_name       = excluded.display_name,
    stack              = excluded.stack,
    status             = excluded.status,
    finish_position    = excluded.finish_position,
    eliminated_in_hand = excluded.eliminated_in_hand;

  -- 7. Ação e eventos (append-only).
  insert into public.tournament_actions (
    id, tournament_id, sequence, action_type, payload, actor_role, actor_user_id,
    actor_player_id, origin, expected_version, resulting_version, hand_number, client_created_at
  ) values (
    p_action_id, p_tournament_id, v_sequence, p_action_type, p_action_payload, p_actor_role,
    p_actor_user_id, p_actor_player_id, p_origin, p_expected_version, v_version,
    case when v_in_hand then v_hand_no end, p_client_created_at
  );

  insert into public.tournament_events (
    tournament_id, action_id, sequence, event_index, hand_number, event_type, payload
  )
  select
    p_tournament_id,
    p_action_id,
    v_sequence,
    (e.ordinality - 1)::integer,
    coalesce((e.value ->> 'handNumber')::integer, case when v_in_hand then v_hand_no end),
    e.value ->> 'type',
    e.value
  from jsonb_array_elements(p_events) with ordinality as e (value, ordinality);

  -- 8. Projeção da mão.
  if v_hand_no is not null then
    insert into public.hands as h (
      tournament_id, hand_number, button_player_id, small_blind_player_id, big_blind_player_id,
      small_blind, big_blind, phase, street, pots, completed_at
    ) values (
      p_tournament_id,
      v_hand_no,
      (v_hand ->> 'buttonPlayerId')::uuid,
      (v_hand ->> 'smallBlindPlayerId')::uuid,
      (v_hand ->> 'bigBlindPlayerId')::uuid,
      (v_hand -> 'blinds' ->> 'smallBlind')::bigint,
      (v_hand -> 'blinds' ->> 'bigBlind')::bigint,
      (v_hand ->> 'phase')::public.hand_phase,
      (v_hand ->> 'street')::public.street,
      v_hand -> 'pots',
      case when v_hand ->> 'phase' = 'complete' then now() end
    )
    on conflict (tournament_id, hand_number) do update set
      phase        = excluded.phase,
      street       = excluded.street,
      pots         = excluded.pots,
      completed_at = coalesce(h.completed_at, excluded.completed_at);
  end if;

  -- 9. Snapshot oficial.
  update public.tournaments t set
    state               = p_new_state,
    version             = v_version,
    last_sequence       = v_sequence,
    status              = (p_new_state ->> 'status')::public.tournament_status,
    current_blind_level = (p_new_state ->> 'blindLevelIndex')::integer,
    current_hand_number = coalesce(v_hand_no, 0),
    finished_at         = case
                            when p_new_state ->> 'status' = 'finished'
                            then coalesce(t.finished_at, now())
                            else t.finished_at
                          end
  where t.id = p_tournament_id;

  -- 10. Ajuste administrativo auditado.
  if p_adjustment is not null then
    insert into public.admin_adjustments (
      tournament_id, kind, reason, author_user_id, action_id, references_action_id,
      hand_number, details
    ) values (
      p_tournament_id,
      (p_adjustment ->> 'kind')::public.adjustment_kind,
      p_adjustment ->> 'reason',
      p_actor_user_id,
      p_action_id,
      (p_adjustment ->> 'referencesActionId')::uuid,
      coalesce((p_adjustment ->> 'handNumber')::integer, v_hand_no),
      coalesce(p_adjustment -> 'details', '{}'::jsonb)
    );
  end if;

  return query select 'committed'::text, v_sequence, v_version;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões: somente service_role (Edge Functions)
-- -----------------------------------------------------------------------------

revoke all on function public.create_tournament(uuid, uuid, jsonb, jsonb, text)
  from public, anon, authenticated;
revoke all on function public.commit_tournament_action(
  uuid, uuid, integer, text, jsonb, public.actor_role, uuid, uuid,
  public.action_origin, timestamptz, jsonb, jsonb, jsonb
) from public, anon, authenticated;

grant execute on function public.create_tournament(uuid, uuid, jsonb, jsonb, text)
  to service_role;
grant execute on function public.commit_tournament_action(
  uuid, uuid, integer, text, jsonb, public.actor_role, uuid, uuid,
  public.action_origin, timestamptz, jsonb, jsonb, jsonb
) to service_role;
