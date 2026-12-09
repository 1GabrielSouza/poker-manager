/**
 * Núcleo da Edge Function `apply-action` (CLAUDE.md 5.8 e 8):
 * autentica → valida a intenção → idempotência → autoria (organizador ou
 * jogador vinculado) → modo offline → versão → motor de poker → commit atômico.
 */
import {
  applyAction,
  type Actor,
  type EngineAction,
} from '../../../src/features/poker-engine/index.ts'
import type { AdjustmentInput, AdjustmentKind, Backend } from './backend.ts'
import { fail, ok, type HandlerResult } from './http.ts'
import {
  invalid,
  isRecord,
  isSafeInt,
  isShortText,
  isUuid,
  okValue,
  type Parsed,
} from './validation.ts'

/** Sem pulsação do dispositivo administrativo há mais que isso → mesa offline (5.8). */
export const ADMIN_OFFLINE_THRESHOLD_MS = 10_000

const ADJUSTMENT_KINDS: readonly AdjustmentKind[] = [
  'void_hand',
  'undo_last_action',
  'blind_level_change',
  'offline_recovery',
  'player_device_release',
  'admin_device_transfer',
]

/** Ação sem autoria: o servidor define `by` a partir da sessão. */
type ClientAction = DistributiveOmit<EngineAction, 'by' | 'expectedVersion'>
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export interface ApplyActionRequest {
  tournamentId: string
  actionId: string
  expectedVersion: number
  action: ClientAction
  origin: 'online' | 'offline_sync'
  clientCreatedAt: string | null
  adjustment: AdjustmentInput | null
}

function parseAction(raw: unknown): Parsed<ClientAction> {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return invalid('Ação ausente ou sem tipo.')
  }
  const playerId = raw.playerId
  const needsPlayer = () =>
    isUuid(playerId) ? null : invalid<ClientAction>('playerId deve ser um UUID.')

  switch (raw.type) {
    case 'CHECK':
    case 'CALL':
    case 'FOLD':
    case 'ALL_IN':
    case 'REMOVE_PLAYER':
      return needsPlayer() ?? okValue({ type: raw.type, playerId: playerId as string })
    case 'BET':
      if (!isSafeInt(raw.amount)) return invalid('amount deve ser inteiro.')
      return (
        needsPlayer() ?? okValue({ type: 'BET', playerId: playerId as string, amount: raw.amount })
      )
    case 'RAISE':
      if (!isSafeInt(raw.to)) return invalid('to deve ser inteiro.')
      return needsPlayer() ?? okValue({ type: 'RAISE', playerId: playerId as string, to: raw.to })
    case 'ADD_PLAYER':
      // O identificador do jogador é gerado no servidor.
      if (!isShortText(raw.name, 40)) return invalid('name deve ter de 1 a 40 caracteres.')
      return okValue({ type: 'ADD_PLAYER', playerId: '', name: raw.name.trim() })
    case 'START_TOURNAMENT':
      if (!isUuid(raw.buttonPlayerId)) return invalid('buttonPlayerId deve ser um UUID.')
      return okValue({ type: 'START_TOURNAMENT', buttonPlayerId: raw.buttonPlayerId })
    case 'SET_BLIND_LEVEL':
      if (!isSafeInt(raw.levelIndex)) return invalid('levelIndex deve ser inteiro.')
      return okValue({ type: 'SET_BLIND_LEVEL', levelIndex: raw.levelIndex })
    case 'AWARD_POTS': {
      const winners = raw.winners
      if (
        !Array.isArray(winners) ||
        winners.length > 10 ||
        !winners.every((pot) => Array.isArray(pot) && pot.length <= 10 && pot.every(isUuid))
      ) {
        return invalid('winners deve ser uma lista de listas de UUIDs.')
      }
      return okValue({ type: 'AWARD_POTS', winners: winners as string[][] })
    }
    case 'PAUSE':
    case 'RESUME':
    case 'START_HAND':
    case 'CONFIRM_FINISH':
      return okValue({ type: raw.type })
    default:
      return invalid('Tipo de ação desconhecido.')
  }
}

function parseAdjustment(raw: unknown): Parsed<AdjustmentInput | null> {
  if (raw === undefined || raw === null) return okValue(null)
  if (!isRecord(raw)) return invalid('adjustment inválido.')
  const kind = raw.kind
  if (typeof kind !== 'string' || !ADJUSTMENT_KINDS.includes(kind as AdjustmentKind)) {
    return invalid('adjustment.kind inválido.')
  }
  if (typeof raw.reason !== 'string' || raw.reason.trim().length < 3 || raw.reason.length > 500) {
    return invalid('adjustment.reason deve ter de 3 a 500 caracteres.')
  }
  const reference = raw.referencesActionId ?? null
  if (reference !== null && !isUuid(reference)) {
    return invalid('adjustment.referencesActionId deve ser um UUID.')
  }
  return okValue({
    kind: kind as AdjustmentKind,
    reason: raw.reason.trim(),
    referencesActionId: reference,
  })
}

export function parseApplyActionRequest(body: unknown): Parsed<ApplyActionRequest> {
  if (!isRecord(body)) return invalid('Corpo inválido.')
  if (!isUuid(body.tournamentId)) return invalid('tournamentId deve ser um UUID.')
  if (!isUuid(body.actionId)) return invalid('actionId deve ser um UUID.')
  if (!isSafeInt(body.expectedVersion) || body.expectedVersion < 0) {
    return invalid('expectedVersion deve ser inteiro não negativo.')
  }
  const origin = body.origin ?? 'online'
  if (origin !== 'online' && origin !== 'offline_sync') return invalid('origin inválido.')
  const clientCreatedAt = body.clientCreatedAt ?? null
  if (
    clientCreatedAt !== null &&
    (typeof clientCreatedAt !== 'string' || Number.isNaN(Date.parse(clientCreatedAt)))
  ) {
    return invalid('clientCreatedAt deve ser data ISO.')
  }
  const action = parseAction(body.action)
  if (!action.ok) return action
  const adjustment = parseAdjustment(body.adjustment)
  if (!adjustment.ok) return adjustment

  return okValue({
    tournamentId: body.tournamentId,
    actionId: body.actionId,
    expectedVersion: body.expectedVersion,
    action: action.value,
    origin,
    clientCreatedAt,
    adjustment: adjustment.value,
  })
}

export async function handleApplyAction(
  backend: Backend,
  jwt: string | null,
  body: unknown,
): Promise<HandlerResult> {
  if (!jwt) return fail(401, 'UNAUTHENTICATED', 'Sessão ausente.')
  const user = await backend.getUser(jwt)
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada.')

  const parsed = parseApplyActionRequest(body)
  if (!parsed.ok) return fail(400, 'BAD_REQUEST', parsed.error)
  const request = parsed.value

  // Idempotência: reenvio devolve o resultado original sem reprocessar.
  const existing = await backend.findAction(request.actionId)
  if (existing) {
    if (existing.tournamentId !== request.tournamentId) {
      return fail(409, 'ACTION_ID_CONFLICT', 'Identificador de ação já utilizado.')
    }
    return ok({
      outcome: 'duplicate',
      sequence: existing.sequence,
      version: existing.resultingVersion,
    })
  }

  const tournament = await backend.loadTournament(request.tournamentId)
  if (!tournament) return fail(404, 'NOT_FOUND', 'Torneio não encontrado.')

  let actor: Actor
  if (user.id === tournament.organizerId && !user.isAnonymous) {
    actor = { role: 'organizer' }
  } else {
    const playerId = await backend.findPlayerBinding(tournament.id, user.id)
    if (!playerId) return fail(403, 'FORBIDDEN', 'Você não participa deste torneio.')
    actor = { role: 'player', playerId }
  }

  if (actor.role === 'player') {
    if (request.adjustment || request.origin === 'offline_sync') {
      return fail(403, 'FORBIDDEN', 'Operação exclusiva do organizador.')
    }
    const heartbeat = await backend.getAdminHeartbeat(tournament.id)
    if (heartbeat) {
      const last = heartbeat.lastHeartbeatAt?.getTime() ?? 0
      if (backend.now().getTime() - last > ADMIN_OFFLINE_THRESHOLD_MS) {
        return fail(409, 'TABLE_OFFLINE', 'Mesa em modo offline — fale com o organizador.')
      }
    }
  }

  if (request.expectedVersion !== tournament.version) {
    return fail(409, 'STALE_STATE', 'A mesa foi atualizada; confira o estado antes de agir.', {
      currentVersion: tournament.version,
    })
  }

  const clientAction =
    request.action.type === 'ADD_PLAYER'
      ? { ...request.action, playerId: backend.randomUUID() }
      : request.action
  const engineAction = {
    ...clientAction,
    by: actor,
    expectedVersion: tournament.version,
  } as EngineAction

  const result = applyAction(tournament.state, engineAction)
  if (!result.ok) {
    const status =
      result.error.code === 'FORBIDDEN' ? 403 : result.error.code === 'STALE_STATE' ? 409 : 422
    return fail(status, result.error.code, result.error.message)
  }

  const commit = await backend.commitAction({
    actionId: request.actionId,
    tournamentId: tournament.id,
    expectedVersion: tournament.version,
    actionType: clientAction.type,
    payload: { ...clientAction },
    actorRole: actor.role,
    actorUserId: user.id,
    actorPlayerId: actor.role === 'player' ? actor.playerId : null,
    origin: request.origin,
    clientCreatedAt: request.clientCreatedAt,
    newState: result.state,
    events: result.events,
    adjustment: request.adjustment,
  })

  if (commit.outcome === 'stale') {
    return fail(409, 'STALE_STATE', 'A mesa foi atualizada; confira o estado antes de agir.', {
      currentVersion: commit.version,
    })
  }
  return ok({
    outcome: commit.outcome,
    sequence: commit.sequence,
    version: commit.version,
    events: commit.outcome === 'committed' ? result.events : [],
  })
}
