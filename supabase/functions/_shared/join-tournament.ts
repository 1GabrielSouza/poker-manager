/**
 * Núcleo da Edge Function `join-tournament` (entrada por QR Code/link, 5.8):
 * sem `playerId` lista os participantes; com `playerId` vincula o dispositivo.
 */
import type { Backend } from './backend.ts'
import { fail, ok, type HandlerResult } from './http.ts'
import { sha256Hex, timingSafeEqual } from './tokens.ts'
import { isRecord, isUuid } from './validation.ts'

export async function handleJoinTournament(
  backend: Backend,
  jwt: string | null,
  body: unknown,
): Promise<HandlerResult> {
  if (!jwt) return fail(401, 'UNAUTHENTICATED', 'Sessão ausente.')
  const user = await backend.getUser(jwt)
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada.')

  if (!isRecord(body) || !isUuid(body.tournamentId) || typeof body.joinToken !== 'string') {
    return fail(400, 'BAD_REQUEST', 'Informe tournamentId e joinToken.')
  }
  const { tournamentId, joinToken, playerId } = body
  if (playerId !== undefined && !isUuid(playerId)) {
    return fail(400, 'BAD_REQUEST', 'playerId deve ser um UUID.')
  }

  const storedHash = await backend.getJoinTokenHash(tournamentId)
  const receivedHash = await sha256Hex(joinToken.slice(0, 200))
  // Mesma resposta para torneio inexistente e token errado.
  if (!storedHash || !timingSafeEqual(storedHash, receivedHash)) {
    return fail(403, 'INVALID_JOIN_TOKEN', 'Link de entrada inválido.')
  }

  const tournament = await backend.loadTournament(tournamentId)
  if (!tournament || tournament.state.status === 'finished') {
    return fail(409, 'TOURNAMENT_CLOSED', 'Este torneio já foi encerrado.')
  }

  if (playerId === undefined) {
    return ok({ players: await backend.listJoinablePlayers(tournamentId) })
  }

  const player = tournament.state.players.find((p) => p.id === playerId)
  if (!player) return fail(404, 'NOT_FOUND', 'Participante não encontrado.')

  const claim = await backend.claimPlayer(tournamentId, playerId, user.id)
  switch (claim) {
    case 'claimed':
    case 'already-yours':
      return ok({ playerId, name: player.name })
    case 'taken':
      return fail(
        409,
        'PLAYER_TAKEN',
        'Este participante já está vinculado a outro dispositivo. Peça ao organizador para liberá-lo.',
      )
    case 'user-has-other':
      return fail(409, 'ALREADY_JOINED', 'Este dispositivo já está vinculado a outro participante.')
  }
}
