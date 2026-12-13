-- =============================================================================
-- Gestão de entrada (CLAUDE.md 5.8)
--
-- * release_player_device: o organizador libera o vínculo de um participante
--   ("trocar dispositivo"). O aparelho antigo perde o acesso na hora e o
--   participante volta a poder ser reivindicado pelo QR. Gera ajuste auditado
--   (player_device_release) com autor, motivo e participante. O identificador
--   do usuário anônimo NÃO vai para o ajuste (jogadores leem ajustes após o
--   encerramento).
-- * rotate_join_token: troca o token do QR. O banco continua guardando só o
--   hash; o QR antigo deixa de funcionar e quem já entrou não é afetado.
--
-- A checagem de "dispositivo administrativo autorizado" é feita na Edge
-- Function. Funções executáveis somente pelo service_role.
-- =============================================================================

grant update on public.tournament_secrets to service_role;

create function public.rotate_join_token(
  p_tournament_id uuid,
  p_user_id       uuid,
  p_token_hash    text
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.lock_tournament_as_organizer(p_tournament_id, p_user_id);

  update public.tournament_secrets s
  set join_token_hash = p_token_hash,
      rotated_at      = now()
  where s.tournament_id = p_tournament_id;

  if not found then
    raise exception 'Torneio sem token de entrada.' using errcode = 'P0002';
  end if;
end;
$$;

create function public.release_player_device(
  p_tournament_id uuid,
  p_user_id       uuid,
  p_player_id     uuid,
  p_reason        text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_claimed_at timestamptz;
begin
  perform private.lock_tournament_as_organizer(p_tournament_id, p_user_id);

  delete from public.player_devices d
  where d.tournament_id = p_tournament_id and d.player_id = p_player_id
  returning d.claimed_at into v_claimed_at;

  if not found then
    return 'not_claimed';
  end if;

  insert into public.admin_adjustments (tournament_id, kind, reason, author_user_id, details)
  values (
    p_tournament_id,
    'player_device_release',
    p_reason,
    p_user_id,
    jsonb_build_object('playerId', p_player_id, 'claimedAt', v_claimed_at)
  );
  return 'released';
end;
$$;

revoke all on function public.rotate_join_token(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.release_player_device(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rotate_join_token(uuid, uuid, text) to service_role;
grant execute on function public.release_player_device(uuid, uuid, uuid, text) to service_role;
