/**
 * Testa os núcleos das Edge Functions contra o banco real (PGlite + migrations),
 * com um Backend em SQL equivalente ao de produção (supabase-backend.deno.ts).
 */
import { randomUUID } from 'node:crypto'

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

import { handleAdminDevice } from '../functions/_shared/admin-device'
import { handleApplyAction } from '../functions/_shared/apply-action'
import type { AuthUser, Backend, CommitOutcome } from '../functions/_shared/backend'
import { handleCreateTournament } from '../functions/_shared/create-tournament'
import type { HandlerResult } from '../functions/_shared/http'
import { handleJoinTournament } from '../functions/_shared/join-tournament'
import { handleManageEntry } from '../functions/_shared/manage-entry'
import { sha256Hex } from '../functions/_shared/tokens'
import { createPgBackend } from './pg-backend'
import { createTestDatabase } from './test-db'

let db: PGlite
const sessions = new Map<string, AuthUser>()
// Relógio do backend alinhado ao relógio do banco (now() da pulsação).
let clock = new Date()

// Sessões (tokens fictícios → usuários)
const ORGANIZER = { token: 'jwt-organizer', id: randomUUID(), isAnonymous: false }
const STRANGER_ORG = { token: 'jwt-stranger', id: randomUUID(), isAnonymous: false }
const PHONE_A = { token: 'jwt-phone-a', id: randomUUID(), isAnonymous: true }
const PHONE_B = { token: 'jwt-phone-b', id: randomUUID(), isAnonymous: true }
const PHONE_C = { token: 'jwt-phone-c', id: randomUUID(), isAnonymous: true }

// IDs de dispositivo (gerados no cliente)
const ADMIN_DEVICE = 'dispositivo-admin-AAAA-0001'
const SECOND_DEVICE = 'dispositivo-admin-BBBB-0002'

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
    // O organizador age a partir do dispositivo autorizado, salvo se o teste mudar.
    ...(token === ORGANIZER.token ? { deviceId: ADMIN_DEVICE } : {}),
    ...extra,
  })
  if (result.status === 200) {
    version = (result.body as { version: number }).version
  }
  return result
}

beforeAll(async () => {
  db = await createTestDatabase()
  backend = createPgBackend({
    db,
    resolveUser: (jwt) => sessions.get(jwt) ?? null,
    now: () => clock,
  })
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

function device(token: string, body: Record<string, unknown>): Promise<HandlerResult> {
  return handleAdminDevice(backend, token, { tournamentId, ...body })
}

describe('admin-device', () => {
  it('sem dispositivo registrado, o organizador ainda não age', async () => {
    const result = await act(ORGANIZER.token, { type: 'ADD_PLAYER', name: 'Ana' })
    expect(result.status).toBe(409)
    expect(errorOf(result)).toBe('ADMIN_DEVICE_NOT_REGISTERED')
  })

  it('só o organizador dono gerencia o dispositivo', async () => {
    const op = { deviceId: ADMIN_DEVICE, operation: 'register' }
    expect((await device(PHONE_A.token, op)).status).toBe(403)
    expect((await device(STRANGER_ORG.token, op)).status).toBe(403)
    expect((await handleAdminDevice(backend, null, op)).status).toBe(401)
  })

  it('valida deviceId e operação', async () => {
    expect(
      (await device(ORGANIZER.token, { deviceId: 'curto', operation: 'register' })).status,
    ).toBe(400)
    expect((await device(ORGANIZER.token, { deviceId: ADMIN_DEVICE, operation: 'x' })).status).toBe(
      400,
    )
    const badDevice = await act(ORGANIZER.token, { type: 'PAUSE' }, { deviceId: 'a b c' })
    expect(badDevice.status).toBe(400)
  })

  it('o primeiro dispositivo é autorizado; os seguintes ficam somente leitura', async () => {
    const first = await device(ORGANIZER.token, { deviceId: ADMIN_DEVICE, operation: 'register' })
    expect(first.body).toEqual({ status: 'authorized' })
    // Registrar de novo é idempotente.
    const again = await device(ORGANIZER.token, { deviceId: ADMIN_DEVICE, operation: 'register' })
    expect(again.body).toEqual({ status: 'authorized' })
    const second = await device(ORGANIZER.token, { deviceId: SECOND_DEVICE, operation: 'register' })
    expect(second.body).toEqual({ status: 'read_only' })
  })

  it('o banco guarda apenas o hash do ID do dispositivo', async () => {
    const r = await db.query<{ device_id_hash: string }>(
      'select device_id_hash from public.admin_devices where tournament_id = $1',
      [tournamentId],
    )
    expect(r.rows[0]?.device_id_hash).toBe(await sha256Hex(ADMIN_DEVICE))
  })

  it('pulsação só é aceita do dispositivo autorizado', async () => {
    const okBeat = await device(ORGANIZER.token, { deviceId: ADMIN_DEVICE, operation: 'heartbeat' })
    expect(okBeat.status).toBe(200)
    const readOnly = await device(ORGANIZER.token, {
      deviceId: SECOND_DEVICE,
      operation: 'heartbeat',
    })
    expect(readOnly.status).toBe(403)
    expect(errorOf(readOnly)).toBe('READ_ONLY_DEVICE')
  })

  it('dispositivo somente leitura não registra ações', async () => {
    const result = await act(ORGANIZER.token, { type: 'PAUSE' }, { deviceId: SECOND_DEVICE })
    expect(result.status).toBe(403)
    expect(errorOf(result)).toBe('READ_ONLY_DEVICE')
    const withoutDevice = await handleApplyAction(backend, ORGANIZER.token, {
      tournamentId,
      actionId: randomUUID(),
      expectedVersion: version,
      action: { type: 'PAUSE' },
    })
    expect(errorOf(withoutDevice)).toBe('READ_ONLY_DEVICE')
  })

  it('transferência exige confirmação e motivo, e é auditada', async () => {
    const unconfirmed = await device(ORGANIZER.token, {
      deviceId: SECOND_DEVICE,
      operation: 'transfer',
      reason: 'Tablet sem bateria',
    })
    expect(errorOf(unconfirmed)).toBe('CONFIRMATION_REQUIRED')
    const noReason = await device(ORGANIZER.token, {
      deviceId: SECOND_DEVICE,
      operation: 'transfer',
      confirm: true,
    })
    expect(noReason.status).toBe(400)

    const moved = await device(ORGANIZER.token, {
      deviceId: SECOND_DEVICE,
      operation: 'transfer',
      confirm: true,
      reason: 'Tablet sem bateria',
    })
    expect(moved.body).toEqual({ status: 'authorized', transferred: true })

    // O anterior foi revogado.
    const oldBeat = await device(ORGANIZER.token, {
      deviceId: ADMIN_DEVICE,
      operation: 'heartbeat',
    })
    expect(errorOf(oldBeat)).toBe('READ_ONLY_DEVICE')
    const oldAction = await act(ORGANIZER.token, { type: 'PAUSE' })
    expect(errorOf(oldAction)).toBe('READ_ONLY_DEVICE')

    // Volta o controle ao dispositivo principal dos demais testes.
    await device(ORGANIZER.token, {
      deviceId: ADMIN_DEVICE,
      operation: 'transfer',
      confirm: true,
      reason: 'Tablet recarregado',
    })
    const audit = await db.query<{ reason: string; author_user_id: string }>(
      `select reason, author_user_id from public.admin_adjustments
       where tournament_id = $1 and kind = 'admin_device_transfer' order by created_at`,
      [tournamentId],
    )
    expect(audit.rows).toEqual([
      { reason: 'Tablet sem bateria', author_user_id: ORGANIZER.id },
      { reason: 'Tablet recarregado', author_user_id: ORGANIZER.id },
    ])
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

function entry(token: string, body: Record<string, unknown>): Promise<HandlerResult> {
  return handleManageEntry(backend, token, { tournamentId, deviceId: ADMIN_DEVICE, ...body })
}

function join(token: string, extra: Record<string, unknown> = {}): Promise<HandlerResult> {
  return handleJoinTournament(backend, token, { tournamentId, joinToken, ...extra })
}

describe('manage-entry: liberar vínculo de jogador', () => {
  const reason = 'Celular descarregou'

  it('só o organizador, do dispositivo autorizado, libera vínculos', async () => {
    const [ana] = playerIds
    const body = { operation: 'release_player', playerId: ana, reason, confirm: true }
    expect((await entry(PHONE_A.token, body)).status).toBe(403)
    expect((await entry(STRANGER_ORG.token, body)).status).toBe(403)
    const readOnly = await entry(ORGANIZER.token, { ...body, deviceId: SECOND_DEVICE })
    expect(errorOf(readOnly)).toBe('READ_ONLY_DEVICE')
    expect((await handleManageEntry(backend, null, { tournamentId })).status).toBe(401)
  })

  it('exige confirmação, motivo e participante do torneio', async () => {
    const [ana] = playerIds
    const noConfirm = await entry(ORGANIZER.token, {
      operation: 'release_player',
      playerId: ana,
      reason,
    })
    expect(errorOf(noConfirm)).toBe('CONFIRMATION_REQUIRED')
    const noReason = await entry(ORGANIZER.token, {
      operation: 'release_player',
      playerId: ana,
      confirm: true,
    })
    expect(noReason.status).toBe(400)
    const unknown = await entry(ORGANIZER.token, {
      operation: 'release_player',
      playerId: randomUUID(),
      reason,
      confirm: true,
    })
    expect(unknown.status).toBe(404)
    const badOp = await entry(ORGANIZER.token, { operation: 'apagar_tudo' })
    expect(badOp.status).toBe(400)
  })

  it('troca de dispositivo: libera, outro aparelho assume, e o antigo perde o acesso', async () => {
    const [ana] = playerIds
    const release = (why: string) =>
      entry(ORGANIZER.token, {
        operation: 'release_player',
        playerId: ana,
        reason: why,
        confirm: true,
      })

    expect((await release(reason)).body).toEqual({ status: 'released' })

    // O aparelho antigo não age mais pelo participante.
    const oldPhone = await act(PHONE_A.token, { type: 'PAUSE' })
    expect(oldPhone.status).toBe(403)

    // O participante volta a aparecer como livre e outro aparelho assume.
    const list = await join(PHONE_C.token)
    const players = (list.body as { players: { id: string; claimed: boolean }[] }).players
    expect(players.find((p) => p.id === ana)?.claimed).toBe(false)
    expect((await join(PHONE_C.token, { playerId: ana })).status).toBe(200)

    // Liberar sem vínculo ativo: 409.
    await release('Troca de volta')
    const again = await release('De novo')
    expect(errorOf(again)).toBe('PLAYER_NOT_CLAIMED')

    // O aparelho original reassume para os testes seguintes.
    expect((await join(PHONE_A.token, { playerId: ana })).status).toBe(200)
  })

  it('cada liberação gera ajuste auditado com autor, motivo e participante', async () => {
    const rows = await db.query<{
      reason: string
      author_user_id: string
      details: { playerId: string }
    }>(
      `select reason, author_user_id, details from public.admin_adjustments
       where tournament_id = $1 and kind = 'player_device_release' order by created_at`,
      [tournamentId],
    )
    expect(rows.rows.map((r) => r.reason)).toEqual([reason, 'Troca de volta'])
    expect(rows.rows.every((r) => r.author_user_id === ORGANIZER.id)).toBe(true)
    expect(rows.rows.every((r) => r.details.playerId === playerIds[0])).toBe(true)
    // Sem identificador do usuário anônimo nos detalhes (jogadores leem ajustes após o fim).
    expect(JSON.stringify(rows.rows)).not.toContain(PHONE_A.id)
    expect(JSON.stringify(rows.rows)).not.toContain(PHONE_C.id)
  })
})

describe('manage-entry: novo QR de entrada', () => {
  it('exige confirmação e o dispositivo autorizado', async () => {
    expect(errorOf(await entry(ORGANIZER.token, { operation: 'rotate_join_token' }))).toBe(
      'CONFIRMATION_REQUIRED',
    )
    const readOnly = await entry(ORGANIZER.token, {
      operation: 'rotate_join_token',
      confirm: true,
      deviceId: SECOND_DEVICE,
    })
    expect(errorOf(readOnly)).toBe('READ_ONLY_DEVICE')
    expect(
      (await entry(PHONE_A.token, { operation: 'rotate_join_token', confirm: true })).status,
    ).toBe(403)
  })

  it('gera token novo, invalida o antigo e guarda só o hash', async () => {
    const previous = joinToken
    const rotated = await entry(ORGANIZER.token, { operation: 'rotate_join_token', confirm: true })
    expect(rotated.status).toBe(200)
    const next = (rotated.body as { joinToken: string }).joinToken
    expect(next).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(next).not.toBe(previous)

    const old = await handleJoinTournament(backend, PHONE_C.token, {
      tournamentId,
      joinToken: previous,
    })
    expect(errorOf(old)).toBe('INVALID_JOIN_TOKEN')
    joinToken = next
    expect((await join(PHONE_C.token)).status).toBe(200)
    expect(await backend.getJoinTokenHash(tournamentId)).toBe(await sha256Hex(next))
  })

  it('quem já entrou continua vinculado após o novo QR', async () => {
    expect(await backend.findPlayerBinding(tournamentId, PHONE_A.id)).toBe(playerIds[0])
    expect(await backend.findPlayerBinding(tournamentId, PHONE_B.id)).toBe(playerIds[1])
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
    // Quem não participa do torneio não descobre nada sobre a ação existente.
    const outsider = await handleApplyAction(backend, PHONE_C.token, request)
    expect(outsider.status).toBe(403)
    expect(JSON.stringify(outsider.body)).not.toContain('duplicate')
    const otherOrganizer = await handleApplyAction(backend, STRANGER_ORG.token, request)
    expect(otherOrganizer.status).toBe(403)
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

  it('rejeita ajuste incompatível com a ação', async () => {
    const mismatched = await act(
      ORGANIZER.token,
      { type: 'PAUSE' },
      { adjustment: { kind: 'blind_level_change', reason: 'Motivo qualquer' } },
    )
    expect(mismatched.status).toBe(400)
    const unsupported = await act(
      ORGANIZER.token,
      { type: 'PAUSE' },
      {
        adjustment: {
          kind: 'void_hand',
          reason: 'Mão errada',
          referencesActionId: randomUUID(),
        },
      },
    )
    expect(unsupported.status).toBe(400)
    const recoveryOnline = await act(
      ORGANIZER.token,
      { type: 'PAUSE' },
      { adjustment: { kind: 'offline_recovery', reason: 'Fila local' } },
    )
    expect(recoveryOnline.status).toBe(400)
  })

  it('organizador registra ajuste auditado', async () => {
    const result = await act(
      ORGANIZER.token,
      { type: 'SET_BLIND_LEVEL', levelIndex: 1 },
      { adjustment: { kind: 'blind_level_change', reason: 'Relógio atrasado' } },
    )
    expect(result.status).toBe(200)
    const rows = await db.query<{ reason: string; author_user_id: string }>(
      `select reason, author_user_id from public.admin_adjustments
       where tournament_id = $1 and kind = 'blind_level_change'`,
      [tournamentId],
    )
    expect(rows.rows).toEqual([{ reason: 'Relógio atrasado', author_user_id: ORGANIZER.id }])
  })

  it('mesa offline: jogadores bloqueados, organizador continua', async () => {
    // Última pulsação há 11 s (limite: 10 s).
    await db.query(
      'update public.admin_devices set last_heartbeat_at = $2 where tournament_id = $1',
      [tournamentId, new Date(clock.getTime() - 11_000)],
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

    // Pulsação real do dispositivo autorizado: jogadores voltam a agir.
    const beat = await device(ORGANIZER.token, { deviceId: ADMIN_DEVICE, operation: 'heartbeat' })
    expect(beat.status).toBe(200)
    clock = new Date()
    const tournamentAfter = await backend.loadTournament(tournamentId)
    const next = tournamentAfter?.state.hand?.actorPlayerId
    const nextPhone = next === playerIds[0] ? PHONE_A : PHONE_B
    const allowed = await act(nextPhone.token, { type: 'CHECK', playerId: next })
    expect(allowed.status).toBe(200)
  })
})

/**
 * Backend que força a corrida: cada requisição espera na barreira (depois de
 * ler o estado e checar idempotência, antes do motor e do commit) até todas
 * chegarem. Assim as duas passam pelas checagens prévias da Edge Function
 * com a mesma versão, e quem decide é a transação SQL (FOR UPDATE).
 */
function racingBackend(base: Backend, participants: number) {
  const outcomes: CommitOutcome['outcome'][] = []
  const released: (() => void)[] = []
  let arrived = 0
  const racing: Backend = {
    ...base,
    getAdminDevice: async (id) => {
      const device = await base.getAdminDevice(id)
      arrived += 1
      if (arrived < participants) {
        await new Promise<void>((resolve) => released.push(resolve))
      } else {
        released.forEach((resolve) => {
          resolve()
        })
      }
      return device
    },
    commitAction: async (input) => {
      const result = await base.commitAction(input)
      outcomes.push(result.outcome)
      return result
    },
  }
  return { backend: racing, outcomes }
}

async function currentVersion(): Promise<number> {
  const tournament = await backend.loadTournament(tournamentId)
  if (!tournament) throw new Error('torneio sumiu')
  return tournament.version
}

async function actionCount(): Promise<number> {
  const r = await db.query<{ n: number }>(
    'select count(*)::int as n from public.tournament_actions where tournament_id = $1',
    [tournamentId],
  )
  return r.rows[0]?.n ?? -1
}

async function actorNow(): Promise<string> {
  const tournament = await backend.loadTournament(tournamentId)
  const actor = tournament?.state.hand?.actorPlayerId
  if (!actor) throw new Error('sem jogador da vez')
  return actor
}

describe('apply-action: concorrência, duplicidade e ordem', () => {
  it('duas ações diferentes na mesma versão: a transação aceita só uma', async () => {
    const before = await currentVersion()
    const actions = await actionCount()
    const carla = await actorNow()
    expect(carla).toBe(playerIds[2])
    const race = racingBackend(backend, 2)
    const request = (action: Record<string, unknown>) =>
      handleApplyAction(race.backend, ORGANIZER.token, {
        tournamentId,
        actionId: randomUUID(),
        expectedVersion: before,
        deviceId: ADMIN_DEVICE,
        action,
      })

    const results = await Promise.all([
      request({ type: 'CHECK', playerId: carla }),
      request({ type: 'BET', playerId: carla, amount: 40 }),
    ])

    // As duas chegaram ao commit; o SQL serializou e recusou a segunda.
    expect(race.outcomes.sort()).toEqual(['committed', 'stale'])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const loser = results.find((r) => r.status === 409)
    expect(loser && errorOf(loser)).toBe('STALE_STATE')
    expect(await currentVersion()).toBe(before + 1)
    expect(await actionCount()).toBe(actions + 1)
    version = before + 1
  })

  it('jogador e organizador agindo ao mesmo tempo: vale o primeiro aceito', async () => {
    const before = await currentVersion()
    const ana = await actorNow()
    expect(ana).toBe(playerIds[0])
    const race = racingBackend(backend, 2)
    const fold = (token: string, extra: Record<string, unknown>) =>
      handleApplyAction(race.backend, token, {
        tournamentId,
        actionId: randomUUID(),
        expectedVersion: before,
        action: { type: 'FOLD', playerId: ana },
        ...extra,
      })

    const [fromPlayer, fromOrganizer] = await Promise.all([
      fold(PHONE_A.token, {}),
      fold(ORGANIZER.token, { deviceId: ADMIN_DEVICE }),
    ])

    expect(race.outcomes.sort()).toEqual(['committed', 'stale'])
    expect([fromPlayer.status, fromOrganizer.status].sort()).toEqual([200, 409])
    // Um único FOLD gravado para Ana nesta versão.
    const folds = await db.query<{ n: number }>(
      `select count(*)::int as n from public.tournament_actions
       where tournament_id = $1 and expected_version = $2`,
      [tournamentId, before],
    )
    expect(folds.rows[0]?.n).toBe(1)
    expect(await currentVersion()).toBe(before + 1)
    version = before + 1
  })

  it('mesma ação enviada duas vezes em paralelo: gravada uma vez, reenvio vira duplicata', async () => {
    const before = await currentVersion()
    const actions = await actionCount()
    const bruno = await actorNow()
    expect(bruno).toBe(playerIds[1])
    const race = racingBackend(backend, 2)
    const request = {
      tournamentId,
      actionId: randomUUID(),
      expectedVersion: before,
      action: { type: 'FOLD', playerId: bruno },
    }

    const [first, second] = await Promise.all([
      handleApplyAction(race.backend, PHONE_B.token, request),
      handleApplyAction(race.backend, PHONE_B.token, request),
    ])

    // Ambas passaram pela checagem prévia de idempotência; o SQL detectou a duplicata.
    expect(race.outcomes.sort()).toEqual(['committed', 'duplicate'])
    expect([first.status, second.status]).toEqual([200, 200])
    const outcomes = [first, second].map((r) => (r.body as { outcome: string }).outcome).sort()
    expect(outcomes).toEqual(['committed', 'duplicate'])
    // Mesmo resultado para quem reenviou: mesma sequência e versão.
    const bodies = [first, second].map((r) => r.body as { sequence: number; version: number })
    expect(bodies[0]?.sequence).toBe(bodies[1]?.sequence)
    expect(bodies[0]?.version).toBe(before + 1)
    expect(await actionCount()).toBe(actions + 1)
    version = before + 1
  })

  it('ação fora de ordem (versão à frente da atual) é rejeitada', async () => {
    const before = await currentVersion()
    const result = await handleApplyAction(backend, ORGANIZER.token, {
      tournamentId,
      actionId: randomUUID(),
      expectedVersion: before + 5,
      deviceId: ADMIN_DEVICE,
      action: { type: 'START_HAND' },
    })
    expect(result.status).toBe(409)
    expect(errorOf(result)).toBe('STALE_STATE')
    expect(await currentVersion()).toBe(before)
  })

  it('jogador agindo fora da vez é rejeitado sem gravar nada', async () => {
    const before = await currentVersion()
    const actions = await actionCount()
    // Nova mão: quem age primeiro não é a Ana (PHONE_A).
    const started = await act(ORGANIZER.token, { type: 'START_HAND' })
    expect(started.status).toBe(200)
    const actor = await actorNow()
    const outOfTurnPlayer = playerIds.find(
      (id) => id !== actor && (id === playerIds[0] || id === playerIds[1]),
    )
    const phone = outOfTurnPlayer === playerIds[0] ? PHONE_A : PHONE_B
    const result = await act(phone.token, { type: 'FOLD', playerId: outOfTurnPlayer })
    expect(result.status).toBe(422)
    expect(errorOf(result)).toBe('NOT_YOUR_TURN')
    expect(await currentVersion()).toBe(before + 1)
    expect(await actionCount()).toBe(actions + 1)
  })

  it('sequência e versões do histórico são contíguas, sem buracos nem repetição', async () => {
    const r = await db.query<{
      sequence: number
      expected_version: number
      resulting_version: number
    }>(
      `select sequence::int, expected_version, resulting_version
       from public.tournament_actions where tournament_id = $1 order by sequence`,
      [tournamentId],
    )
    r.rows.forEach((row, index) => {
      expect(row.sequence).toBe(index + 1)
      expect(row.resulting_version).toBe(row.expected_version + 1)
      if (index > 0) {
        expect(row.expected_version).toBe(r.rows[index - 1]?.resulting_version)
      }
    })
    expect(r.rows.at(-1)?.resulting_version).toBe(await currentVersion())
  })
})
