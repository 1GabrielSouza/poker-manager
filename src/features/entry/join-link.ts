/**
 * Link de entrada do QR Code (CLAUDE.md 5.8): /entrar/<torneio>#<token>.
 *
 * O token vai no fragmento (#): navegadores não o enviam ao servidor, então ele
 * não aparece em logs de hospedagem nem no cabeçalho Referer.
 */
export const JOIN_PATH = '/entrar'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
/** Token gerado pelo servidor: 32 bytes em base64url. */
export const JOIN_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/

export interface JoinLink {
  tournamentId: string
  joinToken: string
}

export function buildJoinUrl(origin: string, tournamentId: string, joinToken: string): string {
  if (!UUID.test(tournamentId)) throw new Error('Identificador de torneio inválido.')
  if (!JOIN_TOKEN_FORMAT.test(joinToken)) throw new Error('Token de entrada inválido.')
  return `${new URL(origin).origin}${JOIN_PATH}/${tournamentId}#${joinToken}`
}

export function parseJoinUrl(input: string | URL): JoinLink | null {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  const match = new RegExp(`^${JOIN_PATH}/([^/]+)/?$`).exec(url.pathname)
  const tournamentId = match?.[1]
  const joinToken = url.hash.slice(1)
  if (!tournamentId || !UUID.test(tournamentId) || !JOIN_TOKEN_FORMAT.test(joinToken)) {
    return null
  }
  return { tournamentId, joinToken }
}
