/**
 * Núcleo da Edge Function `manage-entry` (CLAUDE.md 5.8), exclusiva do
 * organizador no dispositivo autorizado:
 * - release_player: libera o vínculo de um participante ("trocar
 *   dispositivo"); o aparelho antigo perde o acesso na hora.
 * - rotate_join_token: gera um novo token do QR; o antigo deixa de valer e
 *   quem já entrou continua vinculado.
 */
import { isTournamentOrganizer, requireAuthorizedDevice } from './authorization.ts'
import type { Backend } from './backend.ts'
import { fail, ok, type HandlerResult } from './http.ts'
import { generateJoinToken, sha256Hex } from './tokens.ts'
import { isDeviceId, isRecord, isUuid } from './validation.ts'

export async function handleManageEntry(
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
  const operation = body.operation
  if (operation !== 'release_player' && operation !== 'rotate_join_token') {
    return fail(400, 'BAD_REQUEST', 'operation deve ser release_player ou rotate_join_token.')
  }
  const deviceId = body.deviceId ?? null
  if (deviceId !== null && !isDeviceId(deviceId)) {
    return fail(400, 'BAD_REQUEST', 'deviceId inválido.')
  }

  const tournament = await backend.loadTournament(body.tournamentId)
  if (!tournament) return fail(404, 'NOT_FOUND', 'Torneio não encontrado.')
  if (!isTournamentOrganizer(user, tournament)) {
    return fail(403, 'FORBIDDEN', 'Somente o organizador do torneio gerencia a entrada.')
  }
  const denied = await requireAuthorizedDevice(backend, tournament.id, deviceId)
  if (denied) return denied

  if (operation === 'rotate_join_token') {
    if (body.confirm !== true) {
      return fail(
        400,
        'CONFIRMATION_REQUIRED',
        'Confirme: o QR atual deixará de funcionar para quem ainda não entrou.',
      )
    }
    const joinToken = generateJoinToken()
    await backend.rotateJoinToken(tournament.id, user.id, await sha256Hex(joinToken))
    // Devolvido uma única vez; o banco guarda apenas o hash.
    return ok({ joinToken })
  }

  // release_player
  if (!isUuid(body.playerId)) return fail(400, 'BAD_REQUEST', 'playerId deve ser um UUID.')
  const playerId = body.playerId
  if (!tournament.state.players.some((p) => p.id === playerId)) {
    return fail(404, 'NOT_FOUND', 'Participante não encontrado neste torneio.')
  }
  if (body.confirm !== true) {
    return fail(
      400,
      'CONFIRMATION_REQUIRED',
      'Confirme: o aparelho atual deste participante perderá o acesso.',
    )
  }
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (reason.length < 3 || reason.length > 500) {
    return fail(400, 'BAD_REQUEST', 'Informe o motivo (3 a 500 caracteres).')
  }

  const result = await backend.releasePlayerDevice(tournament.id, user.id, playerId, reason)
  if (result === 'not_claimed') {
    return fail(
      409,
      'PLAYER_NOT_CLAIMED',
      'Este participante não está vinculado a nenhum aparelho.',
    )
  }
  return ok({ status: 'released' })
}
