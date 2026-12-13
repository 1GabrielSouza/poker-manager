/**
 * O servidor guarda só o hash do token do QR, então reexibir o QR depende de
 * uma cópia local no dispositivo do organizador. Em outro aparelho (ou se o
 * cache for limpo), o caminho é gerar um novo QR (rotate_join_token).
 */
import { JOIN_TOKEN_FORMAT } from './join-link'

const PREFIX = 'poker-manager:join-token:'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function keyFor(tournamentId: string): string {
  if (!UUID.test(tournamentId)) throw new Error('Identificador de torneio inválido.')
  return PREFIX + tournamentId
}

export function saveJoinToken(storage: KeyValueStorage, tournamentId: string, token: string): void {
  if (!JOIN_TOKEN_FORMAT.test(token)) throw new Error('Token de entrada inválido.')
  storage.setItem(keyFor(tournamentId), token)
}

export function readJoinToken(storage: KeyValueStorage, tournamentId: string): string | null {
  const value = storage.getItem(keyFor(tournamentId))
  return value && JOIN_TOKEN_FORMAT.test(value) ? value : null
}

export function clearJoinToken(storage: KeyValueStorage, tournamentId: string): void {
  storage.removeItem(keyFor(tournamentId))
}
