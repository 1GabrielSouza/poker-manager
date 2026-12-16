/**
 * Núcleo da Edge Function `admin-device` (CLAUDE.md 5.8): registro do
 * dispositivo administrativo, pulsação e transferência explícita.
 * Somente o organizador dono do torneio (conta não anônima) pode chamar.
 */
import type { Backend } from './backend.ts'
import { fail, ok, type HandlerResult } from './http.ts'
import { sha256Hex } from './tokens.ts'
import { isDeviceId, isRecord, isUuid } from './validation.ts'

export type AdminDeviceOperation = 'register' | 'heartbeat' | 'transfer'

const OPERATIONS: readonly AdminDeviceOperation[] = ['register', 'heartbeat', 'transfer']

export async function handleAdminDevice(
  backend: Backend,
  jwt: string | null,
  body: unknown,
): Promise<HandlerResult> {
  if (!jwt) return fail(401, 'UNAUTHENTICATED', 'Sessão ausente.')
  const user = await backend.getUser(jwt)
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada.')

  if (!isRecord(body) || !isUuid(body.tournamentId)) {
    return fail(400, 'BAD_REQUEST', 'Informe tournamentId.')
  }
  if (!isDeviceId(body.deviceId)) {
    return fail(400, 'BAD_REQUEST', 'deviceId inválido.')
  }
  const operation = body.operation
  if (typeof operation !== 'string' || !OPERATIONS.includes(operation as AdminDeviceOperation)) {
    return fail(400, 'BAD_REQUEST', 'operation deve ser register, heartbeat ou transfer.')
  }

  const tournament = await backend.loadTournament(body.tournamentId)
  if (!tournament) return fail(404, 'NOT_FOUND', 'Torneio não encontrado.')
  if (user.isAnonymous || user.id !== tournament.organizerId) {
    return fail(403, 'FORBIDDEN', 'Somente o organizador do torneio gerencia o dispositivo.')
  }

  const deviceIdHash = await sha256Hex(body.deviceId)

  switch (operation as AdminDeviceOperation) {
    case 'register': {
      const status = await backend.registerAdminDevice(tournament.id, user.id, deviceIdHash)
      return ok({ status })
    }

    case 'heartbeat': {
      const result = await backend.adminHeartbeat(tournament.id, user.id, deviceIdHash)
      if (result === 'ok') {
        return ok({ status: 'ok', serverTime: backend.now().toISOString() })
      }
      if (result === 'read_only') {
        return fail(
          403,
          'READ_ONLY_DEVICE',
          'Este dispositivo não controla mais a mesa. Outro dispositivo assumiu o controle.',
        )
      }
      return fail(
        409,
        'ADMIN_DEVICE_NOT_REGISTERED',
        'Nenhum dispositivo administrativo registrado.',
      )
    }

    case 'transfer': {
      if (body.confirm !== true) {
        return fail(
          400,
          'CONFIRMATION_REQUIRED',
          'Confirme a transferência: o dispositivo atual perderá o controle da mesa.',
        )
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
      if (reason.length < 3 || reason.length > 500) {
        return fail(400, 'BAD_REQUEST', 'Informe o motivo da transferência (3 a 500 caracteres).')
      }
      const result = await backend.transferAdminDevice(tournament.id, user.id, deviceIdHash, reason)
      return ok({ status: 'authorized', transferred: result === 'transferred' })
    }
  }
}
