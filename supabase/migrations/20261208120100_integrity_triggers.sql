-- =============================================================================
-- Gatilhos de integridade
-- * Histórico append-only: UPDATE/DELETE/TRUNCATE bloqueados para TODOS os
--   papéis, inclusive service_role. Correções viram novos registros (seção 4).
-- * Níveis de blind: múltiplos da unidade mínima e imutáveis após o início.
-- * Jogadores só podem ser removidos durante a preparação.
-- =============================================================================

create function private.reject_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A tabela % é append-only: % não é permitido.', tg_table_name, tg_op
    using errcode = 'P0001',
          hint = 'Registre uma correção em admin_adjustments.';
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['tournament_actions', 'tournament_events', 'admin_adjustments'] loop
    execute format(
      'create trigger %I before update or delete on public.%I
         for each row execute function private.reject_history_mutation()',
      t || '_append_only', t);
    execute format(
      'create trigger %I before truncate on public.%I
         for each statement execute function private.reject_history_mutation()',
      t || '_no_truncate', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------

create function private.check_blind_level()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tournament_id uuid;
  v_status public.tournament_status;
  v_unit bigint;
begin
  if tg_op = 'DELETE' then
    v_tournament_id := old.tournament_id;
  else
    v_tournament_id := new.tournament_id;
  end if;

  select t.status, t.chip_unit into v_status, v_unit
  from public.tournaments t
  where t.id = v_tournament_id;

  if v_status is distinct from 'setup' then
    raise exception 'Níveis de blind só podem ser alterados antes do início do torneio.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.small_blind % v_unit <> 0 or new.big_blind % v_unit <> 0 then
    raise exception 'Blinds devem ser múltiplos da unidade mínima de ficha (%).', v_unit
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger blind_levels_check
  before insert or update or delete on public.blind_levels
  for each row execute function private.check_blind_level();

-- -----------------------------------------------------------------------------

create function private.check_player_removal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.tournaments t
    where t.id = old.tournament_id and t.status <> 'setup'
  ) then
    raise exception 'Jogadores só podem ser removidos antes do início do torneio.'
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger players_removal_check
  before delete on public.players
  for each row execute function private.check_player_removal();

-- -----------------------------------------------------------------------------

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tournaments_touch_updated_at
  before update on public.tournaments
  for each row execute function private.touch_updated_at();

create trigger players_touch_updated_at
  before update on public.players
  for each row execute function private.touch_updated_at();
