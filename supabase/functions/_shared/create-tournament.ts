/** Núcleo da Edge Function `create-tournament` (exige conta, não sessão anônima). */
import { createTournament } from '../../../src/features/poker-engine/index.ts'
import type { Backend } from './backend.ts'
import { fail, ok, type HandlerResult } from './http.ts'
import { generateJoinToken, sha256Hex } from './tokens.ts'
import { isRecord, isSafeInt, isShortText } from './validation.ts'

const MAX_LEVELS = 50

export async function handleCreateTournament(
  backend: Backend,
  jwt: string | null,
  body: unknown,
): Promise<HandlerResult> {
  if (!jwt) return fail(401, 'UNAUTHENTICATED', 'Sessão ausente.')
  const user = await backend.getUser(jwt)
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada.')
  if (user.isAnonymous) {
    return fail(403, 'FORBIDDEN', 'Entre com sua conta de organizador para criar torneios.')
  }

  if (!isRecord(body)) return fail(400, 'BAD_REQUEST', 'Corpo inválido.')
  const { name, startingStack, chipUnit, levels } = body
  if (!isShortText(name, 80)) return fail(400, 'BAD_REQUEST', 'name deve ter de 1 a 80 caracteres.')
  if (!isSafeInt(startingStack) || !isSafeInt(chipUnit)) {
    return fail(400, 'BAD_REQUEST', 'startingStack e chipUnit devem ser inteiros.')
  }
  if (!Array.isArray(levels) || levels.length === 0 || levels.length > MAX_LEVELS) {
    return fail(400, 'BAD_REQUEST', `Informe de 1 a ${String(MAX_LEVELS)} níveis de blind.`)
  }
  const parsedLevels: { smallBlind: number; bigBlind: number; durationMinutes: number }[] = []
  for (const level of levels) {
    if (
      !isRecord(level) ||
      !isSafeInt(level.smallBlind) ||
      !isSafeInt(level.bigBlind) ||
      !isSafeInt(level.durationMinutes) ||
      level.durationMinutes < 1 ||
      level.durationMinutes > 240
    ) {
      return fail(
        400,
        'BAD_REQUEST',
        'Cada nível precisa de smallBlind, bigBlind e durationMinutes (1–240).',
      )
    }
    parsedLevels.push({
      smallBlind: level.smallBlind,
      bigBlind: level.bigBlind,
      durationMinutes: level.durationMinutes,
    })
  }

  const created = createTournament({
    name: name.trim(),
    startingStack,
    chipUnit,
    blindLevels: parsedLevels.map(({ smallBlind, bigBlind }) => ({ smallBlind, bigBlind })),
  })
  if (!created.ok) return fail(422, created.error.code, created.error.message)

  const tournamentId = backend.randomUUID()
  const joinToken = generateJoinToken()
  await backend.createTournament({
    id: tournamentId,
    organizerId: user.id,
    state: created.state,
    levels: parsedLevels,
    joinTokenHash: await sha256Hex(joinToken),
  })

  // O token só é devolvido agora (para o QR Code); o banco guarda apenas o hash.
  return ok({ tournamentId, joinToken, version: created.state.version }, 201)
}
