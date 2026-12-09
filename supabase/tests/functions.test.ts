/**
 * Testa os núcleos das Edge Functions contra o banco real (PGlite + migrations),
 * com um Backend em SQL equivalente ao de produção (supabase-backend.deno.ts).
 */
import { randomUUID } from 'node:crypto'

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

import type { TournamentState } from '../../src/features/poker-engine'
import { handleApplyAction } from '../functions/_shared/apply-action'
import type { AuthUser, Backend, ClaimResult } from '../functions/_shared/backend'
import { handleCreateTournament } from '../functions/_shared/create-tournament'
import type { HandlerResult } from '../functions/_shared/http'
import { handleJoinTournament } from '../functions/_shared/join-tournament'
import { sha256Hex } from '../functions/_shared/tokens'
import { createTestDatabase, runAs } from './test-db'

let db: PGlite
const sessions = new Map<string, AuthUser>()
let clock = new Date('2026-12-08T20:00:00Z')

function service<T>(fn: () => Promise<T>): Promise<T> {
  return runAs(db, 'service_role', null, fn)
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : undefined
}

/** Backend equivalente ao de produção, executado como service_role. */
function createPgBackend(): Backend {
  return {
    getUser: (jwt) => Promise.resolve(sessions.get(jwt) ?? null),

    loadTournament: (id) =>
      service(async () => {
        const r = await db.query<{
          id: string
          organizer_id: string
          version: number
          state: TournamentState
        }>('select id, organizer_id, version, state from public.tournaments where id = $1', [id])
        const row = r.rows[0]
        return row
          ? { id: row.id, organizerId: row.organizer_id, version: row.version, state: row.state }
          : null
      }),

    findPlayerBinding: (tournamentId, userId) =>
      service(async () => {
        const r = await db.query<{ player_id: string }>(
          'select player_id from public.player_devices where tournament_id = $1 and user_id = $2',
          [tournamentId, userId],
        )
        return r.rows[0]?.player_id ?? null
      }),

    getAdminHeartbeat: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ last_heartbeat_at: Date | null }>(
          'select last_heartbeat_at from public.admin_devices where tournament_id = $1',
          [tournamentId],
        )
        const row = r.rows[0]
        return row ? { lastHeartbeatAt: row.last_heartbeat_at } : null
      }),

    findAction: (actionId) =>
      service(async () => {
        const r = await db.query<{
          tournament_id: string
          sequence: number
          resulting_version: number
        }>(
          'select tournament_id, sequence::int, resulting_version from public.tournament_actions where id = $1',
          [actionId],
        )
        const row = r.rows[0]
        return row
          ? {
              tournamentId: row.tournament_id,
              sequence: row.sequence,
              resultingVersion: row.resulting_version,
            }
          : null
      }),

    commitAction: (input) =>
      service(async () => {
        const r = await db.query<{
          outcome: 'committed' | 'duplicate' | 'stale'
          committed_sequence: number
          committed_version: number
        }>(
          `select outcome, committed_sequence::int, committed_version
           from public.commit_tournament_action(
             $1, $2, $3, $4, $5::jsonb, $6::public.actor_role, $7, $8,
             $9::public.action_origin, $10::timestamptz, $11::jsonb, $12::jsonb, $13::jsonb)`,
          [
            input.actionId,
            input.tournamentId,
            input.expectedVersion,
            input.actionType,
            JSON.stringify(input.payload),
            input.actorRole,
            input.actorUserId,
            input.actorPlayerId,
            input.origin,
            input.clientCreatedAt,
            JSON.stringify(input.newState),
            JSON.stringify(input.events),
            input.adjustment ? JSON.stringify(input.adjustment) : null,
          ],
        )
        const row = r.rows[0]
        if (!row) throw new Error('commit sem retorno')
        return {
          outcome: row.outcome,
          sequence: row.committed_sequence,
          version: row.committed_version,
        }
      }),

    createTournament: (input) =>
      service(async () => {
        await db.query('select public.create_tournament($1, $2, $3::jsonb, $4::jsonb, $5)', [
          input.id,
          input.organizerId,
          JSON.stringify(input.state),
          JSON.stringify(input.levels),
          input.joinTokenHash,
        ])
      }),

    getJoinTokenHash: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ join_token_hash: string }>(
          'select join_token_hash from public.tournament_secrets where tournament_id = $1',
          [tournamentId],
        )
        return r.rows[0]?.join_token_hash ?? null
      }),

    listJoinablePlayers: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ id: string; name: string; seatIndex: number; claimed: boolean }>(
          `select p.id, p.display_name as name, p.seat_index as "seatIndex",
                  (d.player_id is not null) as claimed
           from public.players p
           left join public.player_devices d on d.player_id = p.id
           where p.tournament_id = $1 order by p.seat_index`,
          [tournamentId],
        )
        return r.rows
      }),

    claimPlayer: (tournamentId, playerId, userId) =>
      service(async (): Promise<ClaimResult> => {
        const mine = await db.query<{ player_id: string }>(
          'select player_id from public.player_devices where tournament_id = $1 and user_id = $2',
          [tournamentId, userId],
        )
        const current = mine.rows[0]
        if (current) return current.player_id === playerId ? 'already-yours' : 'user-has-other'
        try {
          await db.query(
            'insert into public.player_devices (player_id, tournament_id, user_id) values ($1, $2, $3)',
            [playerId, tournamentId, userId],
          )
          return 'claimed'
        } catch (error) {
          if (errorCode(error) === '23505') return 'taken'
          throw error
        }
      }),

    randomUUID: () => randomUUID(),
    now: () => clock,
  }
}

// Sessões (tokens fictícios → usuários)
const ORGANIZER = { token: 'jwt-organizer', id: randomUUID(), isAnonymous: false }
const STRANGER_ORG = { token: 'jwt-stranger', id: randomUUID(), isAnonymous: false }
const PHONE_A = { token: 'jwt-phone-a', id: randomUUID(), isAnonymous: true }
const PHONE_B = { token: 'jwt-phone-b', id: randomUUID(), isAnonymous: true }
const PHONE_C = { token: 'jwt-phone-c', id: randomUUID(), isAnonymous: true }

let backend: Backend
let tournamentId: string
let joinToken: string
let version: number
let playerIds: string[] = []

function errorOf(result: HandlerResult): string | undefined {
  return (result.body as { error?: { code: string } }).error?.code
}

async function act(
  token: string,
  action: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<HandlerResult> {
  const result = await handleApplyAction(backend, token, {
    tournamentId,
    actionId: randomUUID(),
    expectedVersion: version,
    action,
    ...extra,
  })
  if (result.status === 200) {
    version = (result.body as { version: number }).version
  }
  return result
}

beforeAll(async () => {
  db = await createTestDatabase()
  backend = createPgBackend()
  for (const user of [ORGANIZER, STRANGER_ORG, PHONE_A, PHONE_B, PHONE_C]) {
    sessions.set(user.token, { id: user.id, isAnonymous: user.isAnonymous })
    await db.query('insert into auth.users (id, is_anonymous) values ($1, $2)', [
      user.id,
      user.isAnonymous,
    ])
  }
})

describe('create-tournament', () => {
  const valid = {
    name: 'Sexta no clube',
    startingStack: 1000,
    chipUnit: 5,
    levels: [
      { smallBlind: 10, bigBlind: 20, durationMinutes: 15 },
      { smallBlind: 20, bigBlind: 40, durationMinutes: 15 },
    ],
  }

  it('exige sessão e conta não anônima', async () => {
    expect((await handleCreateTournament(backend, null, valid)).status).toBe(401)
    expect((await handleCreateTournament(backend, 'jwt-invalido', valid)).status).toBe(401)
    const anonymous = await handleCreateTournament(backend, PHONE_A.token, valid)
    expect(anonymous.status).toBe(403)
  })

  it('valida o corpo e as regras do motor', async () => {
    const bad = await handleCreateTournament(backend, ORGANIZER.token, { ...valid, levels: [] })
    expect(bad.status).toBe(400)
    const rule = await handleCreateTournament(backend, ORGANIZER.token, {
      ...valid,
      levels: [{ smallBlind: 40, bigBlind: 20, durationMinutes: 15 }],
    })
    expect(rule.status).toBe(422)
    expect(errorOf(rule)).toBe('INVALID_CONFIG')
  })

  it('cria o torneio e guarda apenas o hash do token de entrada', async () => {
    const result = await handleCreateTournament(backend, ORGANIZER.token, valid)
    expect(result.status).toBe(201)
    const created = result.body as { tournamentId: string; joinToken: string; version: number }
    tournamentId = created.tournamentId
    joinToken = created.joinToken
    version = created.version
    expect(joinToken).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const stored = await backend.getJoinTokenHash(tournamentId)
    expect(stored).toBe(await sha256Hex(joinToken))
    expect(stored).not.toContain(joinToken)
  })
})

describe('apply-action: preparação pelo organizador', () => {
  it('adiciona jogadores com ids gerados no servidor', async () => {
    for (const name of ['Ana', 'Bruno', 'Carla']) {
      const result = await act(ORGANIZER.token, { type: 'ADD_PLAYER', name, playerId: 'ignorado' })
      expect(result.status).toBe(200)
    }
    const tournament = await backend.loadTournament(tournamentId)
    playerIds = tournament?.state.players.map((p) => p.id) ?? []
    expect(playerIds).toHaveLength(3)
    expect(playerIds.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true)
  })

  it('rejeita organizador de outro torneio', async () => {
    const result = await act(STRANGER_ORG.token, { type: 'PAUSE' })
    expect(result.status).toBe(403)
  })

  it('valida o formato das ações', async () => {
    expect((await act(ORGANIZER.token, { type: 'DROP_TABLE' })).status).toBe(400)
    expect((await act(ORGANIZER.token, { type: 'ADD_PLAYER', name: 'x'.repeat(41) })).status).toBe(
      400,
    )
    expect(
      (await act(ORGANIZER.token, { type: 'BET', playerId: playerIds[0], amount: '50' })).status,
    ).toBe(400)
    expect((await act(ORGANIZER.token, { type: 'AWARD_POTS', winners: 'Ana' })).status).toBe(400)
  })
})

describe('join-tournament', () => {
  it('recusa token inválido', async () => {
    const result = await handleJoinTournament(backend, PHONE_A.token, {
      tournamentId,
      joinToken: 'errado',
    })
    expect(result.status).toBe(403)
    expect(errorOf(result)).toBe('INVALID_JOIN_TOKEN')
  })

  it('lista participantes e vincula um dispositivo por participante', async () => {
    const list = await handleJoinTournament(backend, PHONE_A.token, { tournamentId, joinToken })
    expect(list.status).toBe(200)
    expect((list.body as { players: { name: string; claimed: boolean }[] }).players).toEqual([
      expect.objectContaining({ name: 'Ana', claimed: false }),
      expect.objectContaining({ name: 'Bruno', claimed: false }),
      expect.objectContaining({ name: 'Carla', claimed: false }),
    ])

    const [ana, bruno] = playerIds
    const claimA = await handleJoinTournament(backend, PHONE_A.token, {
      tournamentId,
      joinToken,
      playerId: ana,
    })
    expect(claimA.status).toBe(200)
    // Repetir é idempotente
    const again = await handleJoinTournament(backend, PHONE_A.token, {
      tournamentId,
      joinToken,
      playerId: ana,
    })
    expect(again.status).toBe(200)
    // Outro aparelho não toma o mesmo participante
    const taken = await handleJoinTournament(backend, PHONE_C.token, {
      tournamentId,
      joinToken,
      playerId: ana,
    })
    expect(errorOf(taken)).toBe('PLAYER_TAKEN')
    // O mesmo aparelho não vira dois participantes
    const other = await handleJoinTournament(backend, PHONE_A.token, {
      tournamentId,
      joinToken,
      playerId: bruno,
    })
    expect(errorOf(other)).toBe('ALREADY_JOINED')

    const claimB = await handleJoinTournament(backend, PHONE_B.token, {
      tournamentId,
      joinToken,
      playerId: bruno,
    })
    expect(claimB.status).toBe(200)
  })
})

describe('apply-action: jogo', () => {
  it('organizador inicia torneio e mão', async () => {
    expect(
      (await act(ORGANIZER.token, { type: 'START_TOURNAMENT', buttonPlayerId: playerIds[0] }))
        .status,
    ).toBe(200)
    expect((await act(ORGANIZER.token, { type: 'START_HAND' })).status).toBe(200)
    // 3 jogadores: botão Ana, SB Bruno, BB Carla → Ana age primeiro.
  })

  it('jogador age por si mesmo e não por outro', async () => {
    const [ana, bruno] = playerIds
    const forOther = await act(PHONE_A.token, { type: 'CALL', playerId: bruno })
    expect(forOther.status).toBe(403)
    const own = await act(PHONE_A.token, { type: 'CALL', playerId: ana })
    expect(own.status).toBe(200)
    expect(
      (own.body as { events: { type: string; byOrganizer?: boolean }[] }).events,
    ).toContainEqual(expect.objectContaining({ type: 'PLAYER_ACTED', byOrganizer: false }))
  })

  it('regra do motor violada vira 422 com o código do motor', async () => {
    const [ana] = playerIds
    const result = await act(PHONE_A.token, { type: 'CALL', playerId: ana })
    expect(result.status).toBe(422)
    expect(errorOf(result)).toBe('NOT_YOUR_TURN')
  })

  it('usuário sem vínculo não age', async () => {
    const result = await act(PHONE_C.token, { type: 'FOLD', playerId: playerIds[1] })
    expect(result.status).toBe(403)
  })

  it('versão desatualizada é rejeitada com a versão atual', async () => {
    const result = await handleApplyAction(backend, PHONE_B.token, {
      tournamentId,
      actionId: randomUUID(),
      expectedVersion: version - 1,
      action: { type: 'CALL', playerId: playerIds[1] },
    })
    expect(result.status).toBe(409)
    expect(
      (result.body as { error: { details: { currentVersion: number } } }).error.details,
    ).toEqual({
      currentVersion: version,
    })
  })

  it('reenvio com o mesmo actionId devolve o resultado original', async () => {
    const actionId = randomUUID()
    const request = {
      tournamentId,
      actionId,
      expectedVersion: version,
      action: { type: 'CALL', playerId: playerIds[1] },
    }
    const first = await handleApplyAction(backend, PHONE_B.token, request)
    expect((first.body as { outcome: string }).outcome).toBe('committed')
    version = (first.body as { version: number }).version
    const second = await handleApplyAction(backend, PHONE_B.token, request)
    expect(second.status).toBe(200)
    expect(second.body as { outcome: string; version: number }).toMatchObject({
      outcome: 'duplicate',
      version,
    })
  })

  it('jogador não registra ajuste administrativo nem sincronização offline', async () => {
    const [ana] = playerIds
    const adjustment = await act(
      PHONE_A.token,
      { type: 'FOLD', playerId: ana },
      { adjustment: { kind: 'void_hand', reason: 'teste', referencesActionId: randomUUID() } },
    )
    expect(adjustment.status).toBe(403)
    const offline = await act(
      PHONE_A.token,
      { type: 'FOLD', playerId: ana },
      { origin: 'offline_sync' },
    )
    expect(offline.status).toBe(403)
  })

  it('organizador registra ajuste auditado', async () => {
    const result = await act(
      ORGANIZER.token,
      { type: 'SET_BLIND_LEVEL', levelIndex: 1 },
      { adjustment: { kind: 'blind_level_change', reason: 'Relógio atrasado' } },
    )
    expect(result.status).toBe(200)
    const rows = await db.query<{ reason: string; author_user_id: string }>(
      'select reason, author_user_id from public.admin_adjustments where tournament_id = $1',
      [tournamentId],
    )
    expect(rows.rows).toEqual([{ reason: 'Relógio atrasado', author_user_id: ORGANIZER.id }])
  })

  it('mesa offline: jogadores bloqueados, organizador continua', async () => {
    await db.query(
      `insert into public.admin_devices (tournament_id, device_id, registered_by, last_heartbeat_at)
       values ($1, 'dispositivo-admin-0001', $2, $3)`,
      [tournamentId, ORGANIZER.id, new Date(clock.getTime() - 11_000)],
    )
    // Carla (BB) é a próxima; usa o organizador para não depender de vínculo.
    const tournament = await backend.loadTournament(tournamentId)
    const actor = tournament?.state.hand?.actorPlayerId
    expect(actor).toBe(playerIds[2])

    const [ana] = playerIds
    const blocked = await act(PHONE_A.token, { type: 'FOLD', playerId: ana })
    expect(blocked.status).toBe(409)
    expect(errorOf(blocked)).toBe('TABLE_OFFLINE')

    const byOrganizer = await act(ORGANIZER.token, { type: 'CHECK', playerId: actor })
    expect(byOrganizer.status).toBe(200)

    // Pulsação recente: jogadores voltam a agir normalmente.
    clock = new Date(clock.getTime() + 1_000)
    await db.query(
      'update public.admin_devices set last_heartbeat_at = $2 where tournament_id = $1',
      [tournamentId, clock],
    )
    const tournamentAfter = await backend.loadTournament(tournamentId)
    const next = tournamentAfter?.state.hand?.actorPlayerId
    const nextPhone = next === playerIds[0] ? PHONE_A : PHONE_B
    const allowed = await act(nextPhone.token, { type: 'CHECK', playerId: next })
    expect(allowed.status).toBe(200)
  })
})
