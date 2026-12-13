-- =============================================================================
-- Dispositivo administrativo único (CLAUDE.md 5.8)
--
-- * O primeiro dispositivo em que o organizador abre o painel é registrado;
--   os demais ficam somente leitura.
-- * Troca exige confirmação explícita e gera ajuste auditado
--   (admin_device_transfer), revogando o anterior.
-- * O dispositivo autorizado envia pulsação; sem pulsação há mais de 10 s o
--   servidor rejeita ações de jogadores (verificado na Edge Function).
--
-- O banco guarda apenas o SHA-256 do ID do dispositivo: o organizador pode
-- ler admin_devices (RLS) de qualquer aparelho, e o ID em texto puro
-- permitiria a um aparelho "somente leitura" se passar pelo autorizado.
-- Todas as funções são executáveis somente pelo service_role.
-- =============================================================================

-- Tabela ainda sem dados em produção (verificado em 2026-12-13).
alter table public.admin_devices rename column device_id to device_id_hash;
alter table public.admin_devices drop constraint admin_devices_device_id_check;
alter table public.admin_devices
  add constraint admin_devices_device_hash_format check (device_id_hash ~ '^[0-9a-f]{64}$');

grant insert, update on public.admin_devices to service_role;

-- -----------------------------------------------------------------------------

create function private.lock_tournament_as_organizer(p_tournament_id uuid, p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_organizer uuid;
begin
  select t.organizer_id into v_organizer
  from public.tournaments t
  where t.id = p_tournament_id
  for update;
  if not found then
    raise exception 'Torneio não encontrado.' using errcode = 'P0002';
  end if;
  if v_organizer <> p_user_id then
    raise exception 'Somente o organizador do torneio gerencia o dispositivo administrativo.'
      using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function private.lock_tournament_as_organizer(uuid, uuid) from public;
grant execute on function private.lock_tournament_as_organizer(uuid, uuid) to service_role;

-- Registra o primeiro dispositivo; os seguintes recebem 'read_only'.
create function public.register_admin_device(
  p_tournament_id uuid,
  p_user_id       uuid,
  p_device_hash   text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_current text;
begin
  perform private.lock_tournament_as_organizer(p_tournament_id, p_user_id);

  insert into public.admin_devices (tournament_id, device_id_hash, registered_by, last_heartbeat_at)
  values (p_tournament_id, p_device_hash, p_user_id, now())
  on conflict (tournament_id) do nothing;

  select d.device_id_hash into v_current
  from public.admin_devices d
  where d.tournament_id = p_tournament_id;

  return case when v_current = p_device_hash then 'authorized' else 'read_only' end;
end;
$$;

-- Pulsação: só o dispositivo autorizado atualiza.
create function public.admin_heartbeat(
  p_tournament_id uuid,
  p_user_id       uuid,
  p_device_hash   text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_current text;
begin
  -- Sem trava do torneio: a pulsação é frequente e não altera o jogo.
  if not exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id and t.organizer_id = p_user_id
  ) then
    raise exception 'Somente o organizador do torneio gerencia o dispositivo administrativo.'
      using errcode = 'P0001';
  end if;

  update public.admin_devices d
  set last_heartbeat_at = now()
  where d.tournament_id = p_tournament_id and d.device_id_hash = p_device_hash;
  if found then
    return 'ok';
  end if;

  select d.device_id_hash into v_current
  from public.admin_devices d
  where d.tournament_id = p_tournament_id;
  return case when v_current is null then 'not_registered' else 'read_only' end;
end;
$$;

-- Transferência explícita: troca o dispositivo e registra o ajuste auditado.
create function public.transfer_admin_device(
  p_tournament_id uuid,
  p_user_id       uuid,
  p_device_hash   text,
  p_reason        text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_previous public.admin_devices%rowtype;
begin
  perform private.lock_tournament_as_organizer(p_tournament_id, p_user_id);

  select * into v_previous
  from public.admin_devices d
  where d.tournament_id = p_tournament_id;

  if found and v_previous.device_id_hash = p_device_hash then
    return 'already_authorized';
  end if;

  insert into public.admin_devices (tournament_id, device_id_hash, registered_by, last_heartbeat_at)
  values (p_tournament_id, p_device_hash, p_user_id, now())
  on conflict (tournament_id) do update set
    device_id_hash    = excluded.device_id_hash,
    registered_by     = excluded.registered_by,
    registered_at     = now(),
    last_heartbeat_at = now();

  insert into public.admin_adjustments (tournament_id, kind, reason, author_user_id, details)
  values (
    p_tournament_id,
    'admin_device_transfer',
    p_reason,
    p_user_id,
    jsonb_build_object(
      'hadPreviousDevice', v_previous.tournament_id is not null,
      'previousRegisteredAt', v_previous.registered_at,
      'previousLastHeartbeatAt', v_previous.last_heartbeat_at
    )
  );
  return 'transferred';
end;
$$;

revoke all on function public.register_admin_device(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_heartbeat(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.transfer_admin_device(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.register_admin_device(uuid, uuid, text) to service_role;
grant execute on function public.admin_heartbeat(uuid, uuid, text) to service_role;
grant execute on function public.transfer_admin_device(uuid, uuid, text, text) to service_role;
