-- =============================================================================
-- Row Level Security — menor privilégio
--
-- * anon (sem sessão): nenhum acesso.
-- * authenticated (organizador com conta; jogador com sessão anônima):
--   somente SELECT, filtrado por RLS. Nenhum INSERT/UPDATE/DELETE direto.
-- * service_role (apenas Edge Functions, nunca no navegador): escrita via
--   funções de commit. Possui BYPASSRLS no Supabase.
--
-- Funções auxiliares ficam no schema private (fora da API), com
-- SECURITY DEFINER para evitar recursão de RLS e search_path fixo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

create function private.is_tournament_organizer(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id
      and t.organizer_id = (select auth.uid())
  );
$$;

create function private.is_tournament_player(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.player_devices d
    where d.tournament_id = p_tournament_id
      and d.user_id = (select auth.uid())
  );
$$;

create function private.can_view_tournament(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_tournament_organizer(p_tournament_id)
      or private.is_tournament_player(p_tournament_id);
$$;

-- Jogadores veem eventos gerais e os da mão atual durante o torneio, e todo o
-- histórico após o encerramento (CLAUDE.md 5.8).
create function private.player_can_view_event(p_tournament_id uuid, p_hand_number integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_tournament_player(p_tournament_id)
     and exists (
       select 1 from public.tournaments t
       where t.id = p_tournament_id
         and (
           t.status = 'finished'
           or p_hand_number is null
           or p_hand_number = t.current_hand_number
         )
     );
$$;

create function private.is_finished_tournament_player(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_tournament_player(p_tournament_id)
     and exists (
       select 1 from public.tournaments t
       where t.id = p_tournament_id and t.status = 'finished'
     );
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
revoke all on all functions in schema private from public;
grant execute on function
  private.is_tournament_organizer(uuid),
  private.is_tournament_player(uuid),
  private.can_view_tournament(uuid),
  private.player_can_view_event(uuid, integer),
  private.is_finished_tournament_player(uuid)
to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Privilégios de tabela: remove os padrões amplos do Supabase
-- -----------------------------------------------------------------------------

revoke all on
  public.tournaments,
  public.blind_levels,
  public.players,
  public.player_devices,
  public.admin_devices,
  public.tournament_secrets,
  public.hands,
  public.tournament_actions,
  public.tournament_events,
  public.admin_adjustments
from anon, authenticated;

-- Apenas leitura para usuários autenticados (filtrada por RLS).
-- tournament_secrets fica de fora: nenhum cliente lê o hash do token.
grant select on
  public.tournaments,
  public.blind_levels,
  public.players,
  public.player_devices,
  public.admin_devices,
  public.hands,
  public.tournament_actions,
  public.tournament_events,
  public.admin_adjustments
to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------

alter table public.tournaments        enable row level security;
alter table public.blind_levels       enable row level security;
alter table public.players            enable row level security;
alter table public.player_devices     enable row level security;
alter table public.admin_devices      enable row level security;
alter table public.tournament_secrets enable row level security;
alter table public.hands              enable row level security;
alter table public.tournament_actions enable row level security;
alter table public.tournament_events  enable row level security;
alter table public.admin_adjustments  enable row level security;

-- Torneio, níveis, jogadores e mãos: organizador dono e jogadores vinculados.
create policy tournaments_select on public.tournaments
  for select to authenticated
  using (private.can_view_tournament(id));

create policy blind_levels_select on public.blind_levels
  for select to authenticated
  using (private.can_view_tournament(tournament_id));

create policy players_select on public.players
  for select to authenticated
  using (private.can_view_tournament(tournament_id));

create policy hands_select on public.hands
  for select to authenticated
  using (private.can_view_tournament(tournament_id));

-- Vínculos de dispositivo: o próprio jogador vê o seu; o organizador vê todos.
create policy player_devices_select on public.player_devices
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_tournament_organizer(tournament_id)
  );

-- Dispositivo administrativo: somente o organizador.
create policy admin_devices_select on public.admin_devices
  for select to authenticated
  using (private.is_tournament_organizer(tournament_id));

-- tournament_secrets: RLS ativa e nenhuma política → nenhum acesso de cliente.

-- Comandos brutos (contêm ids de usuário): somente o organizador.
create policy tournament_actions_select on public.tournament_actions
  for select to authenticated
  using (private.is_tournament_organizer(tournament_id));

-- Eventos: organizador sempre; jogador conforme player_can_view_event.
create policy tournament_events_select on public.tournament_events
  for select to authenticated
  using (
    private.is_tournament_organizer(tournament_id)
    or private.player_can_view_event(tournament_id, hand_number)
  );

-- Ajustes: organizador sempre; jogadores após o encerramento.
create policy admin_adjustments_select on public.admin_adjustments
  for select to authenticated
  using (
    private.is_tournament_organizer(tournament_id)
    or private.is_finished_tournament_player(tournament_id)
  );
