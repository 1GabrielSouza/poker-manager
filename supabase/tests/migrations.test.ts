/**
 * Valida as migrations do Supabase em um Postgres real (PGlite/WASM), com um
 * stub mínimo do ambiente Supabase. Os estados gravados vêm do motor de poker,
 * garantindo que o formato do snapshot e as projeções SQL estão alinhados.
 */
import { randomUUID } from 'node:crypto'

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  applyAction,
  createTournament,
  type EngineAction,
  type TournamentState,
} from '../../src/features/poker-engine'

import { createTestDatabase, runAs as runAsOn, type DbRole } from './test-db'

const ORG = { role: 'organizer' } as const

let db: PGlite

const runAs = <T>(role: DbRole, userId: string | null, fn: () => Promise<T>) =>
  runAsOn(db, role, userId, fn)
const asUser = <T>(userId: string, fn: () => Promise<T>) => runAs('authenticated', userId, fn)
const asAnon = <T>(fn: () => Promise<T>) => runAs('anon', null, fn)
const asService = <T>(fn: () => Promise<T>) => runAs('service_role', null, fn)

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const result = await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)
  return result.rows[0]?.n ?? -1
}

interface CommitRow {
  outcome: 'committed' | 'duplicate' | 'stale'
  committed_sequence: number
  committed_version: number
}

interface CommitOptions {
  actorUserId?: string
  actionId?: string
  expectedVersion?: number
  adjustment?: Record<string, unknown>
  /** Adultera o snapshot antes de gravar (simula bug no motor/função). */
  tamper?: (state: TournamentState) => void
}

/** Torneio de teste: aplica o motor e grava pelo commit, como fará a Edge Function. */
class LiveTournament {
  constructor(
    readonly id: string,
    readonly organizerId: string,
    public state: TournamentState,
  ) {}

  async commit(action: EngineAction, options: CommitOptions = {}): Promise<CommitRow> {
    const result = applyAction(this.state, action)
    if (!result.ok) {
      throw new Error(`Motor rejeitou ${action.type}: ${result.error.message}`)
    }
    const payload: Record<string, unknown> = { ...action }
    delete payload.by
    delete payload.expectedVersion

    const actorPlayerId = action.by.role === 'player' ? action.by.playerId : null
    const response = await asService(() =>
      db.query<CommitRow>(
        `select outcome, committed_sequence::int, committed_version
         from public.commit_tournament_action(
           $1, $2, $3, $4, $5::jsonb, $6::public.actor_role, $7, $8,
           'online', null, $9::jsonb, $10::jsonb, $11::jsonb)`,
        [
          options.actionId ?? randomUUID(),
          this.id,
          options.expectedVersion ?? this.state.version,
          action.type,
          JSON.stringify(payload),
          action.by.role,
          options.actorUserId ?? this.organizerId,
          actorPlayerId,
          JSON.stringify(tampered(result.state, options.tamper)),
          JSON.stringify(result.events),
          options.adjustment ? JSON.stringify(options.adjustment) : null,
        ],
      ),
    )
    const row = response.rows[0]
    if (!row) throw new Error('commit sem retorno')
    if (row.outcome === 'committed') {
      this.state = result.state
    }
    return row
  }
}

function tampered(
  state: TournamentState,
  tamper: ((state: TournamentState) => void) | undefined,
): TournamentState {
  if (!tamper) return state
  const copy = structuredClone(state)
  tamper(copy)
  return copy
}

async function createLiveTournament(organizerId: string, name: string): Promise<LiveTournament> {
  const levels = [
    { smallBlind: 10, bigBlind: 20, durationMinutes: 15 },
    { smallBlind: 20, bigBlind: 40, durationMinutes: 15 },
  ]
  const created = createTournament({
    name,
    startingStack: 1000,
    chipUnit: 5,
    blindLevels: levels.map(({ smallBlind, bigBlind }) => ({ smallBlind, bigBlind })),
  })
  if (!created.ok) throw new Error(created.error.message)
  const id = randomUUID()
  await asService(() =>
    db.query(`select public.create_tournament($1, $2, $3::jsonb, $4::jsonb, $5)`, [
      id,
      organizerId,
      JSON.stringify(created.state),
      JSON.stringify(levels),
      'a'.repeat(64),
    ]),
  )
  return new LiveTournament(id, organizerId, created.state)
}

// Usuários
const O1 = randomUUID() // organizador do torneio 1
const O2 = randomUUID() // organizador do torneio 2
const U1 = randomUUID() // jogador anônimo vinculado a P1
const U2 = randomUUID() // jogador anônimo vinculado a P2
const U3 = randomUUID() // usuário anônimo sem vínculo
// Participantes do torneio 1
const P1 = randomUUID()
const P2 = randomUUID()
const P3 = randomUUID()

let t1: LiveTournament
let t2: LiveTournament
let hand1FoldActionId: string

beforeAll(async () => {
  db = await createTestDatabase()

  await db.query(
    `insert into auth.users (id, is_anonymous) values
       ($1, false), ($2, false), ($3, true), ($4, true), ($5, true)`,
    [O1, O2, U1, U2, U3],
  )

  t1 = await createLiveTournament(O1, 'Sexta')
  for (const [id, name] of [
    [P1, 'Ana'],
    [P2, 'Bruno'],
    [P3, 'Carla'],
  ] as const) {
    await t1.commit({ type: 'ADD_PLAYER', playerId: id, name, by: ORG })
  }
  // Vínculo de dispositivo (feito pela Edge Function de entrada via QR).
  await db.query(
    `insert into public.player_devices (player_id, tournament_id, user_id) values
       ($1, $3, $4), ($2, $3, $5)`,
    [P1, P2, t1.id, U1, U2],
  )
  await t1.commit({ type: 'START_TOURNAMENT', buttonPlayerId: P1, by: ORG })

  // Mão 1: botão P1, SB P2, BB P3. P1 e P2 desistem; P3 vence.
  await t1.commit({ type: 'START_HAND', by: ORG })
  hand1FoldActionId = randomUUID()
  await t1.commit(
    { type: 'FOLD', playerId: P1, by: { role: 'player', playerId: P1 } },
    { actorUserId: U1, actionId: hand1FoldActionId },
  )
  await t1.commit({ type: 'FOLD', playerId: P2, by: ORG })

  // Mão 2: botão P2, SB P3, BB P1. P2 paga.
  await t1.commit({ type: 'START_HAND', by: ORG })
  await t1.commit(
    { type: 'CALL', playerId: P2, by: { role: 'player', playerId: P2 } },
    { actorUserId: U2 },
  )

  t2 = await createLiveTournament(O2, 'Domingo')
})

describe('commit_tournament_action: projeções e histórico', () => {
  it('mantém snapshot, versão e sequência alinhados com o motor', async () => {
    const result = await db.query<{ version: number; last_sequence: number; state: unknown }>(
      'select version, last_sequence::int, state from public.tournaments where id = $1',
      [t1.id],
    )
    const row = result.rows[0]
    expect(row?.version).toBe(t1.state.version)
    expect(row?.state).toEqual(t1.state)
    expect(row?.last_sequence).toBe(
      await count('public.tournament_actions where tournament_id = $1', [t1.id]),
    )
  })

  it('projeta stacks e lugares dos jogadores', async () => {
    const result = await db.query<{ id: string; seat_index: number; stack: number }>(
      'select id, seat_index, stack::int from public.players where tournament_id = $1 order by seat_index',
      [t1.id],
    )
    const expected = t1.state.players.map((p, i) => ({ id: p.id, seat_index: i, stack: p.stack }))
    expect(result.rows).toEqual(expected)
    // Conservação: soma dos stacks + contribuições da mão em andamento = 3000
    const committed = t1.state.hand?.seats.reduce((s, seat) => s + seat.committedThisHand, 0) ?? 0
    const stacks = result.rows.reduce((s, r) => s + r.stack, 0)
    expect(stacks + committed).toBe(3000)
  })

  it('projeta as mãos', async () => {
    const result = await db.query<{ hand_number: number; phase: string; button_player_id: string }>(
      'select hand_number, phase, button_player_id from public.hands where tournament_id = $1 order by hand_number',
      [t1.id],
    )
    expect(result.rows).toEqual([
      { hand_number: 1, phase: 'complete', button_player_id: P1 },
      { hand_number: 2, phase: 'betting', button_player_id: P2 },
    ])
  })

  it('grava eventos em ordem, associados à mão', async () => {
    const result = await db.query<{ event_type: string; hand_number: number | null }>(
      `select e.event_type, e.hand_number from public.tournament_events e
       where e.action_id = $1 order by e.event_index`,
      [hand1FoldActionId],
    )
    expect(result.rows).toEqual([{ event_type: 'PLAYER_ACTED', hand_number: 1 }])
  })

  it('reenvio com o mesmo id é idempotente e não grava nada', async () => {
    const before = await count('public.tournament_actions where tournament_id = $1', [t1.id])
    const original = await db.query<{ sequence: number }>(
      'select sequence::int from public.tournament_actions where id = $1',
      [hand1FoldActionId],
    )
    const versionBefore = t1.state.version
    // Mesmo id, ainda que acompanhado de outro estado calculado: nada é gravado.
    const response = await t1.commit(
      { type: 'CALL', playerId: P3, by: ORG },
      { actionId: hand1FoldActionId },
    )
    expect(response.outcome).toBe('duplicate')
    expect(response.committed_sequence).toBe(original.rows[0]?.sequence)
    expect(t1.state.version).toBe(versionBefore)
    expect(await count('public.tournament_actions where tournament_id = $1', [t1.id])).toBe(before)
  })

  it('rejeita ação calculada sobre versão desatualizada', async () => {
    const response = await t1.commit(
      { type: 'CALL', playerId: P3, by: ORG },
      { expectedVersion: t1.state.version - 1 },
    )
    expect(response.outcome).toBe('stale')
  })

  it('rejeita jogador agindo por participante não vinculado a ele', async () => {
    await expect(
      t1.commit(
        { type: 'CALL', playerId: P3, by: { role: 'player', playerId: P3 } },
        { actorUserId: U3 },
      ),
    ).rejects.toThrow(/não vinculado/)
  })

  it('rejeita "organizador" que não é dono do torneio', async () => {
    await expect(t1.commit({ type: 'PAUSE', by: ORG }, { actorUserId: O2 })).rejects.toThrow(
      /Somente o organizador/,
    )
  })

  it('registra ajuste administrativo com autor, motivo e ação', async () => {
    const response = await t1.commit(
      { type: 'SET_BLIND_LEVEL', levelIndex: 1, by: ORG },
      { adjustment: { kind: 'blind_level_change', reason: 'Relógio atrasou' } },
    )
    expect(response.outcome).toBe('committed')
    const result = await db.query<{ kind: string; author_user_id: string; reason: string }>(
      'select kind, author_user_id, reason from public.admin_adjustments where tournament_id = $1',
      [t1.id],
    )
    expect(result.rows).toEqual([
      { kind: 'blind_level_change', author_user_id: O1, reason: 'Relógio atrasou' },
    ])
  })

  it('exige referência ao evento corrigido em anulação/desfazer', async () => {
    await expect(
      db.query(
        `insert into public.admin_adjustments (tournament_id, kind, reason, author_user_id)
         values ($1, 'undo_last_action', 'teste', $2)`,
        [t1.id, O1],
      ),
    ).rejects.toThrow(/admin_adjustments_correction_needs_reference/)
  })

  it('create_tournament rejeita organizador anônimo', async () => {
    await expect(createLiveTournament(U3, 'Anônimo')).rejects.toThrow(/conta autenticada/)
  })
})

describe('integridade', () => {
  it.each(['tournament_actions', 'tournament_events', 'admin_adjustments'])(
    '%s é append-only, inclusive para o service_role',
    async (table) => {
      // service_role: sem privilégio de UPDATE/DELETE (1ª barreira)...
      await expect(
        asService(() => db.query(`update public.${table} set tournament_id = tournament_id`)),
      ).rejects.toThrow(/permission denied|append-only/)
      await expect(asService(() => db.query(`delete from public.${table}`))).rejects.toThrow(
        /permission denied|append-only/,
      )
      // ...e o gatilho barra até o superusuário (2ª barreira).
      await expect(
        db.query(`update public.${table} set tournament_id = tournament_id`),
      ).rejects.toThrow(/append-only/)
      await expect(db.query(`delete from public.${table}`)).rejects.toThrow(/append-only/)
      await expect(db.query(`truncate public.${table} cascade`)).rejects.toThrow(/append-only/)
    },
  )

  it('níveis de blind são imutáveis após o início', async () => {
    await expect(
      db.query('update public.blind_levels set big_blind = 50 where tournament_id = $1', [t1.id]),
    ).rejects.toThrow(/antes do início/)
  })

  it('níveis de blind respeitam a unidade mínima', async () => {
    await expect(
      db.query(`insert into public.blind_levels values ($1, 5, 12, 25, 15)`, [t2.id]),
    ).rejects.toThrow(/múltiplos da unidade/)
    await db.query(`insert into public.blind_levels values ($1, 5, 50, 100, 15)`, [t2.id])
  })

  it('jogadores não podem ser removidos após o início', async () => {
    await expect(db.query('delete from public.players where id = $1', [P3])).rejects.toThrow(
      /antes do início/,
    )
  })

  it('fichas negativas são rejeitadas', async () => {
    await expect(
      db.query('update public.players set stack = -1 where id = $1', [P3]),
    ).rejects.toThrow(/players_stack_check/)
  })
})

describe('RLS e privilégios', () => {
  const tables = [
    'tournaments',
    'blind_levels',
    'players',
    'player_devices',
    'admin_devices',
    'tournament_secrets',
    'hands',
    'tournament_actions',
    'tournament_events',
    'admin_adjustments',
  ]

  it('todas as tabelas têm RLS ativa', async () => {
    const result = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    )
    expect(result.rows.length).toBe(tables.length)
    expect(result.rows.every((r) => r.relrowsecurity)).toBe(true)
  })

  it.each(tables)('anon não lê %s', async (table) => {
    await expect(asAnon(() => db.query(`select * from public.${table}`))).rejects.toThrow(
      /permission denied/,
    )
  })

  it.each(tables)('authenticated não escreve em %s', async (table) => {
    const column = table === 'tournaments' ? 'name' : 'tournament_id'
    await expect(
      asUser(O1, () => db.query(`delete from public.${table} where false`)),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(O1, () => db.query(`update public.${table} set ${column} = ${column} where false`)),
    ).rejects.toThrow(/permission denied/)
  })

  it('authenticated não insere torneio nem executa funções de escrita', async () => {
    await expect(
      asUser(O1, () =>
        db.query(
          `insert into public.tournaments (organizer_id, name, starting_stack, chip_unit, state)
           values ($1, 'x', 1000, 5, '{}')`,
          [O1],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(O1, () =>
        db.query(`select public.create_tournament($1, $2, '{}'::jsonb, '[]'::jsonb, $3)`, [
          randomUUID(),
          O1,
          'a'.repeat(64),
        ]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(U1, () =>
        db.query(
          `select outcome, committed_sequence::int, committed_version
         from public.commit_tournament_action(
             $1, $2, 0, 'FOLD', '{}'::jsonb, 'player', $3, $4, 'online', null,
             '{}'::jsonb, '[]'::jsonb, null)`,
          [randomUUID(), t1.id, U1, P1],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it('ninguém além do service_role lê o hash do token de entrada', async () => {
    await expect(
      asUser(O1, () => db.query('select * from public.tournament_secrets')),
    ).rejects.toThrow(/permission denied/)
  })

  describe('organizador', () => {
    it('vê apenas os próprios torneios', async () => {
      const ids = await asUser(O1, () =>
        db.query<{ id: string }>('select id from public.tournaments'),
      )
      expect(ids.rows.map((r) => r.id)).toEqual([t1.id])
      const other = await asUser(O2, () =>
        db.query<{ id: string }>('select id from public.tournaments'),
      )
      expect(other.rows.map((r) => r.id)).toEqual([t2.id])
    })

    it('vê ações, eventos de todas as mãos, ajustes e vínculos do seu torneio', async () => {
      await asUser(O1, async () => {
        expect(await count('public.tournament_actions')).toBeGreaterThan(0)
        expect(await count('public.tournament_events where hand_number = 1')).toBeGreaterThan(0)
        expect(await count('public.admin_adjustments')).toBe(1)
        expect(await count('public.player_devices')).toBe(2)
      })
    })

    it('não vê dados de torneio alheio', async () => {
      await asUser(O2, async () => {
        expect(await count('public.players')).toBe(0)
        expect(await count('public.tournament_actions')).toBe(0)
        expect(await count('public.tournament_events')).toBe(0)
        expect(await count('public.hands')).toBe(0)
      })
    })
  })

  describe('jogador vinculado', () => {
    it('vê torneio, níveis, todos os jogadores e mãos', async () => {
      await asUser(U1, async () => {
        expect(await count('public.tournaments')).toBe(1)
        expect(await count('public.blind_levels')).toBe(2)
        expect(await count('public.players')).toBe(3)
        expect(await count('public.hands')).toBe(2)
      })
    })

    it('vê só o próprio vínculo de dispositivo', async () => {
      const rows = await asUser(U1, () =>
        db.query<{ player_id: string }>('select player_id from public.player_devices'),
      )
      expect(rows.rows).toEqual([{ player_id: P1 }])
    })

    it('não vê comandos brutos, dispositivo administrativo nem ajustes antes do fim', async () => {
      await asUser(U1, async () => {
        expect(await count('public.tournament_actions')).toBe(0)
        expect(await count('public.admin_devices')).toBe(0)
        expect(await count('public.admin_adjustments')).toBe(0)
      })
    })

    it('vê eventos da mão atual e gerais, mas não de mãos anteriores', async () => {
      await asUser(U1, async () => {
        expect(await count('public.tournament_events where hand_number = 2')).toBeGreaterThan(0)
        expect(await count('public.tournament_events where hand_number is null')).toBeGreaterThan(0)
        expect(await count('public.tournament_events where hand_number = 1')).toBe(0)
      })
    })
  })

  it('usuário sem vínculo não vê nada', async () => {
    await asUser(U3, async () => {
      for (const table of tables.filter((t) => t !== 'tournament_secrets')) {
        expect(await count(`public.${table}`)).toBe(0)
      }
    })
  })
})

describe('conservação de fichas no banco', () => {
  function firstPlayer(state: TournamentState) {
    const player = state.players[0]
    if (!player) throw new Error('sem jogadores')
    return player
  }

  it('rejeita snapshot que cria fichas', async () => {
    await expect(
      t1.commit(
        { type: 'CALL', playerId: P3, by: ORG },
        {
          tamper: (s) => {
            firstPlayer(s).stack += 5
          },
        },
      ),
    ).rejects.toThrow(/Conservação de fichas violada/)
  })

  it('rejeita snapshot que destrói fichas na mão em andamento', async () => {
    await expect(
      t1.commit(
        { type: 'CALL', playerId: P3, by: ORG },
        {
          tamper: (s) => {
            const seat = s.hand?.seats[0]
            if (seat) seat.committedThisHand -= 5
          },
        },
      ),
    ).rejects.toThrow(/Conservação de fichas violada/)
  })

  it('rejeita stack fracionário ou negativo no snapshot', async () => {
    await expect(
      t1.commit(
        { type: 'CALL', playerId: P3, by: ORG },
        {
          tamper: (s) => {
            firstPlayer(s).stack += 0.5
          },
        },
      ),
    ).rejects.toThrow(/inteiro|bigint/)
  })

  it('aceita o snapshot legítimo e mantém o total', async () => {
    const result = await db.query<{ total: number }>(
      `select (select sum(stack) from public.players where tournament_id = $1)::int as total`,
      [t1.id],
    )
    const committed = t1.state.hand?.seats.reduce((n, seat) => n + seat.committedThisHand, 0) ?? 0
    expect((result.rows[0]?.total ?? 0) + committed).toBe(3000)
  })

  it('limita stack inicial e blinds a 10^12 no banco', async () => {
    await expect(
      db.query('update public.tournaments set starting_stack = 1000000000005 where id = $1', [
        t2.id,
      ]),
    ).rejects.toThrow(/tournaments_chip_amount_limit|diverge/)
    const constraint = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint
       where conname in ('tournaments_chip_amount_limit', 'blind_levels_chip_amount_limit')`,
    )
    expect(constraint.rows[0]?.n).toBe(2)
    await expect(
      db.query(`insert into public.blind_levels values ($1, 9, 5, 1000000000005, 15)`, [t2.id]),
    ).rejects.toThrow(/blind_levels_chip_amount_limit/)
  })
})

describe('gestão de entrada (SQL)', () => {
  it.each([
    [
      'rotate_join_token',
      "$1, $2, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'",
    ],
    ['release_player_device', "$1, $2, $1, 'motivo'"],
  ])('%s não é executável por usuários autenticados', async (fn, args) => {
    await expect(
      asUser(O1, () => db.query(`select public.${fn}(${args})`, [t1.id, O1])),
    ).rejects.toThrow(/permission denied/)
  })

  it('rejeita organizador que não é dono do torneio', async () => {
    await expect(
      asService(() =>
        db.query(`select public.rotate_join_token($1, $2, '${'b'.repeat(64)}')`, [t1.id, O2]),
      ),
    ).rejects.toThrow(/Somente o organizador/)
  })
})

describe('dispositivo administrativo (SQL)', () => {
  const HASH = 'a'.repeat(64)

  it.each([
    ['register_admin_device', '$1, $2, $3'],
    ['admin_heartbeat', '$1, $2, $3'],
    ['transfer_admin_device', "$1, $2, $3, 'motivo'"],
  ])('%s não é executável por usuários autenticados', async (fn, args) => {
    await expect(
      asUser(O1, () => db.query(`select public.${fn}(${args})`, [t2.id, O1, HASH])),
    ).rejects.toThrow(/permission denied/)
  })

  it('rejeita organizador que não é dono do torneio', async () => {
    await expect(
      asService(() =>
        db.query('select public.register_admin_device($1, $2, $3)', [t2.id, O1, HASH]),
      ),
    ).rejects.toThrow(/Somente o organizador/)
  })

  it('aceita apenas hash SHA-256 como identificador', async () => {
    await expect(
      db.query(
        `insert into public.admin_devices (tournament_id, device_id_hash, registered_by)
         values ($1, 'id-em-texto-puro-123', $2)`,
        [t2.id, O2],
      ),
    ).rejects.toThrow(/admin_devices_device_hash_format/)
  })

  it('registro e pulsação pelo service_role', async () => {
    const status = await asService(() =>
      db.query<{ s: string }>('select public.register_admin_device($1, $2, $3) as s', [
        t2.id,
        O2,
        HASH,
      ]),
    )
    expect(status.rows[0]?.s).toBe('authorized')
    const beat = await asService(() =>
      db.query<{ s: string }>('select public.admin_heartbeat($1, $2, $3) as s', [
        t2.id,
        O2,
        'b'.repeat(64),
      ]),
    )
    expect(beat.rows[0]?.s).toBe('read_only')
  })
})

describe('privilégios padrão para objetos futuros', () => {
  it('novas tabelas e funções nascem sem acesso para anon/authenticated', async () => {
    await db.exec(`
      create table public.future_table (id int);
      create function public.future_fn() returns int language sql as 'select 1';
    `)
    const result = await db.query<Record<string, boolean>>(`
      select
        has_table_privilege('anon', 'public.future_table', 'SELECT') as anon_table,
        has_table_privilege('authenticated', 'public.future_table', 'SELECT') as auth_table,
        has_function_privilege('anon', 'public.future_fn()', 'EXECUTE') as anon_fn,
        has_function_privilege('authenticated', 'public.future_fn()', 'EXECUTE') as auth_fn`)
    await db.exec('drop table public.future_table; drop function public.future_fn();')
    expect(result.rows[0]).toEqual({
      anon_table: false,
      auth_table: false,
      anon_fn: false,
      auth_fn: false,
    })
  })
})

describe('Realtime', () => {
  it('publica apenas tabelas de estado público', async () => {
    const result = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
       where pubname = 'supabase_realtime' order by tablename`,
    )
    expect(result.rows.map((r) => r.tablename)).toEqual([
      'hands',
      'players',
      'tournament_events',
      'tournaments',
    ])
  })
})
