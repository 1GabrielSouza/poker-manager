import { callFunction, type FunctionCallResult } from '@/lib/supabase'

import { JOIN_TOKEN_FORMAT } from './join-link'

type Call = (name: string, body: Record<string, unknown>) => Promise<FunctionCallResult>

export class EntryError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'EntryError'
    this.code = code
  }
}

function toError(result: FunctionCallResult): EntryError {
  return result.ok
    ? new EntryError('UNEXPECTED_RESPONSE', 'Resposta inesperada do servidor.')
    : new EntryError(result.code, result.message)
}

/** Operações de gestão de entrada (Edge Function `manage-entry`). */
export function createEntryTransport(
  tournamentId: string,
  deviceId: string,
  call: Call = callFunction,
) {
  const send = (operation: string, extra: Record<string, unknown>) =>
    call('manage-entry', { tournamentId, deviceId, operation, ...extra })

  return {
    /** "Trocar dispositivo": o aparelho atual do participante perde o acesso. */
    async releasePlayer(playerId: string, reason: string): Promise<void> {
      const result = await send('release_player', { playerId, reason, confirm: true })
      if (!result.ok) throw toError(result)
    },

    /** Gera um novo QR; o anterior deixa de funcionar. */
    async rotateJoinToken(): Promise<string> {
      const result = await send('rotate_join_token', { confirm: true })
      const data = result.ok ? result.data : null
      const token =
        typeof data === 'object' && data !== null && 'joinToken' in data ? data.joinToken : null
      if (typeof token === 'string' && JOIN_TOKEN_FORMAT.test(token)) return token
      throw toError(result)
    },
  }
}
