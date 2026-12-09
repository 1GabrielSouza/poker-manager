-- =============================================================================
-- Poker Manager — esquema principal
--
-- Modelo (CLAUDE.md, seções 4, 5.8 e 8):
-- * O snapshot oficial do motor fica em tournaments.state; as demais tabelas
--   são projeções para consulta e o histórico append-only.
-- * Clientes (organizador e jogadores) só LEEM, sob RLS. Toda escrita passa por
--   Edge Function → motor de poker → public.commit_tournament_action, que só o
--   service_role pode executar (ver migration de commit).
-- * Fichas são bigint, sempre >= 0. Nada de ponto flutuante.
-- =============================================================================

create schema if not exists private;
comment on schema private is
  'Funções internas (RLS e gatilhos). Não exposto pela API do Supabase.';

-- -----------------------------------------------------------------------------
-- Tipos -- 
-- -----------------------------------------------------------------------------

create type public.tournament_status as enum (
  'setup', 'running', 'paused', 'awaiting-confirmation', 'finished'
);
create type public.player_status as enum ('active', 'eliminated');
create type public.hand_phase as enum ('betting', 'showdown', 'complete');
create type public.street as enum ('preflop', 'flop', 'turn', 'river');
create type public.actor_role as enum ('organizer', 'player');
create type public.action_origin as enum ('online', 'offline_sync');
create type public.adjustment_kind as enum (
  'void_hand',               -- anular mão atual (5.8 a)
  'undo_last_action',        -- desfazer última ação (5.8 b)
  'blind_level_change',      -- avanço/retorno manual de nível (5.7)
  'offline_recovery',        -- resolução de conflito de sincronização (5.8)
  'player_device_release',   -- liberar vínculo de dispositivo do jogador (5.8)
  'admin_device_transfer'    -- transferência do dispositivo administrativo (5.8)
);

-- -----------------------------------------------------------------------------
-- Torneios
-- -----------------------------------------------------------------------------

create table public.tournaments (
  id                  uuid primary key default gen_random_uuid(),
  organizer_id        uuid not null references auth.users (id) on delete restrict,
  name                text not null check (char_length(btrim(name)) between 1 and 80),
  status              public.tournament_status not null default 'setup',
  starting_stack      bigint not null check (starting_stack > 0),
  chip_unit           bigint not null check (chip_unit > 0),
  current_blind_level integer not null default 0 check (current_blind_level >= 0),
  -- 0 = nenhuma mão iniciada
  current_hand_number integer not null default 0 check (current_hand_number >= 0),
  -- Versão do estado do motor (concorrência otimista)
  version             integer not null default 0 check (version >= 0),
  -- Última sequência de ação aceita (ordem total por torneio)
  last_sequence       bigint not null default 0 check (last_sequence >= 0),
  -- Snapshot completo do motor (TournamentState)
  state               jsonb not null check (jsonb_typeof(state) = 'object'),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  finished_at         timestamptz,
  constraint tournaments_stack_multiple_of_unit check (starting_stack % chip_unit = 0)
);
create index tournaments_organizer_idx on public.tournaments (organizer_id);

comment on column public.tournaments.state is
  'Snapshot oficial do motor de poker. Escrito apenas por commit_tournament_action.';

-- -----------------------------------------------------------------------------
-- Níveis de blind (5.7)
-- -----------------------------------------------------------------------------

create table public.blind_levels (
  tournament_id    uuid not null references public.tournaments (id) on delete restrict,
  level_index      integer not null check (level_index >= 0),
  small_blind      bigint not null check (small_blind > 0),
  big_blind        bigint not null check (big_blind > 0),
  duration_minutes integer not null check (duration_minutes between 1 and 240),
  primary key (tournament_id, level_index),
  constraint blind_levels_sb_le_bb check (small_blind <= big_blind)
);

-- -----------------------------------------------------------------------------
-- Jogadores (projeção do snapshot) e vínculos de dispositivo
-- -----------------------------------------------------------------------------

create table public.players (
  -- Mesmo identificador usado como PlayerId no motor
  id                 uuid primary key,
  tournament_id      uuid not null references public.tournaments (id) on delete restrict,
  seat_index         integer not null check (seat_index between 0 and 9),
  display_name       text not null check (char_length(btrim(display_name)) between 1 and 40),
  stack              bigint not null check (stack >= 0),
  status             public.player_status not null default 'active',
  -- Jogador ausente (5.6): posta blinds e desiste automaticamente
  away               boolean not null default false,
  finish_position    integer check (finish_position between 1 and 10),
  eliminated_in_hand integer check (eliminated_in_hand >= 1),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Diferível: a projeção pode reordenar lugares dentro de uma transação
  constraint players_seat_unique unique (tournament_id, seat_index) deferrable initially deferred,
  -- Alvo de chaves estrangeiras compostas (garante mesmo torneio)
  constraint players_tournament_id_unique unique (tournament_id, id)
);

-- Um participante tem um dispositivo por vez; um usuário, um participante por torneio.
create table public.player_devices (
  player_id     uuid primary key,
  tournament_id uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  claimed_at    timestamptz not null default now(),
  constraint player_devices_player_fk foreign key (tournament_id, player_id)
    references public.players (tournament_id, id) on delete cascade,
  constraint player_devices_user_unique unique (tournament_id, user_id)
);
create index player_devices_user_idx on public.player_devices (user_id);

-- -----------------------------------------------------------------------------
-- Dispositivo administrativo e segredos (nunca expostos a jogadores)
-- -----------------------------------------------------------------------------

create table public.admin_devices (
  tournament_id     uuid primary key references public.tournaments (id) on delete restrict,
  device_id         text not null check (char_length(device_id) between 16 and 128),
  registered_by     uuid not null references auth.users (id) on delete restrict,
  registered_at     timestamptz not null default now(),
  last_heartbeat_at timestamptz
);

create table public.tournament_secrets (
  tournament_id   uuid primary key references public.tournaments (id) on delete restrict,
  -- SHA-256 (hex) do token do QR Code/link; o token em si nunca é armazenado
  join_token_hash text not null check (join_token_hash ~ '^[0-9a-f]{64}$'),
  rotated_at      timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Mãos (projeção)
-- -----------------------------------------------------------------------------

create table public.hands (
  tournament_id         uuid not null references public.tournaments (id) on delete restrict,
  hand_number           integer not null check (hand_number >= 1),
  button_player_id      uuid not null,
  small_blind_player_id uuid not null,
  big_blind_player_id   uuid not null,
  small_blind           bigint not null check (small_blind > 0),
  big_blind             bigint not null check (big_blind > 0),
  phase                 public.hand_phase not null,
  street                public.street not null,
  pots                  jsonb not null default '[]' check (jsonb_typeof(pots) = 'array'),
  started_at            timestamptz not null default now(),
  completed_at          timestamptz,
  voided_at             timestamptz,
  primary key (tournament_id, hand_number),
  constraint hands_button_fk foreign key (tournament_id, button_player_id)
    references public.players (tournament_id, id),
  constraint hands_small_blind_fk foreign key (tournament_id, small_blind_player_id)
    references public.players (tournament_id, id),
  constraint hands_big_blind_fk foreign key (tournament_id, big_blind_player_id)
    references public.players (tournament_id, id)
);

-- -----------------------------------------------------------------------------
-- Histórico append-only: ações (comandos aceitos) e eventos do motor
-- -----------------------------------------------------------------------------

create table public.tournament_actions (
  -- UUID gerado pelo cliente: chave de idempotência
  id                uuid primary key,
  tournament_id     uuid not null references public.tournaments (id) on delete restrict,
  sequence          bigint not null check (sequence >= 1),
  action_type       text not null check (action_type ~ '^[A-Z_]{3,32}$'),
  payload           jsonb not null check (jsonb_typeof(payload) = 'object'),
  actor_role        public.actor_role not null,
  -- Sem FK: a auditoria sobrevive à remoção do usuário
  actor_user_id     uuid not null,
  actor_player_id   uuid,
  origin            public.action_origin not null default 'online',
  expected_version  integer not null check (expected_version >= 0),
  resulting_version integer not null,
  hand_number       integer check (hand_number >= 1),
  client_created_at timestamptz,
  created_at        timestamptz not null default now(),
  constraint tournament_actions_sequence_unique unique (tournament_id, sequence),
  constraint tournament_actions_tournament_id_unique unique (tournament_id, id),
  constraint tournament_actions_version_step check (resulting_version = expected_version + 1),
  constraint tournament_actions_player_actor check (
    (actor_role = 'player') = (actor_player_id is not null)
  ),
  constraint tournament_actions_player_fk foreign key (tournament_id, actor_player_id)
    references public.players (tournament_id, id)
);

create table public.tournament_events (
  id            bigint generated always as identity primary key,
  tournament_id uuid not null references public.tournaments (id) on delete restrict,
  action_id     uuid not null,
  sequence      bigint not null check (sequence >= 1),
  event_index   integer not null check (event_index >= 0),
  hand_number   integer check (hand_number >= 1),
  event_type    text not null check (event_type ~ '^[A-Z_]{3,40}$'),
  payload       jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at    timestamptz not null default now(),
  constraint tournament_events_action_fk foreign key (tournament_id, action_id)
    references public.tournament_actions (tournament_id, id) on delete restrict,
  constraint tournament_events_order_unique unique (action_id, event_index)
);
create index tournament_events_sequence_idx
  on public.tournament_events (tournament_id, sequence, event_index);
create index tournament_events_hand_idx
  on public.tournament_events (tournament_id, hand_number);

-- -----------------------------------------------------------------------------
-- Ajustes administrativos (append-only): autor, motivo e referência
-- -----------------------------------------------------------------------------

create table public.admin_adjustments (
  id                   uuid primary key default gen_random_uuid(),
  tournament_id        uuid not null references public.tournaments (id) on delete restrict,
  kind                 public.adjustment_kind not null,
  reason               text not null check (char_length(btrim(reason)) between 3 and 500),
  author_user_id       uuid not null,
  -- Ação que aplicou a correção (quando houver mudança de estado do jogo)
  action_id            uuid,
  -- Ação/evento corrigido
  references_action_id uuid,
  hand_number          integer check (hand_number >= 1),
  details              jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  created_at           timestamptz not null default now(),
  constraint admin_adjustments_action_fk foreign key (tournament_id, action_id)
    references public.tournament_actions (tournament_id, id) on delete restrict,
  constraint admin_adjustments_reference_fk foreign key (tournament_id, references_action_id)
    references public.tournament_actions (tournament_id, id) on delete restrict,
  constraint admin_adjustments_correction_needs_reference check (
    kind not in ('void_hand', 'undo_last_action') or references_action_id is not null
  ),
  constraint admin_adjustments_game_change_needs_action check (
    kind not in ('void_hand', 'undo_last_action', 'blind_level_change') or action_id is not null
  )
);
create index admin_adjustments_tournament_idx
  on public.admin_adjustments (tournament_id, created_at);
