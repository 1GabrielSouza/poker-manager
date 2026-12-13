import { callFunction, type FunctionCallResult } from '@/lib/supabase'

import type { AdminDeviceTransport } from './admin-session'

type Call = (name: string, body: Record<string, unknown>) => Promise<FunctionCallResult>

export class AdminDeviceError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AdminDeviceError'
    this.code = code
  }
}

function statusOf(data: unknown): unknown {
  return typeof data === 'object' && data !== null && 'status' in data ? data.status : undefined
}

function asError(result: FunctionCallResult): AdminDeviceError {
  return result.ok
    ? new AdminDeviceError('UNEXPECTED_RESPONSE', 'Resposta inesperada do servidor.')
    : new AdminDeviceError(result.code, result.message)
}

/** Liga a sessão do dispositivo à Edge Function `admin-device`. */
export function createAdminDeviceTransport(
  tournamentId: string,
  deviceId: string,
  call: Call = callFunction,
): AdminDeviceTransport & { transfer(reason: string): Promise<void> } {
  const send = (operation: string, extra: Record<string, unknown> = {}) =>
    call('admin-device', { tournamentId, deviceId, operation, ...extra })

  return {
    async register() {
      const result = await send('register')
      const status = result.ok ? statusOf(result.data) : undefined
      if (status === 'authorized' || status === 'read_only') return status
      throw asError(result)
    },

    async heartbeat() {
      const result = await send('heartbeat')
      if (result.ok && statusOf(result.data) === 'ok') return 'ok'
      if (!result.ok && result.code === 'READ_ONLY_DEVICE') return 'read_only'
      if (!result.ok && result.code === 'ADMIN_DEVICE_NOT_REGISTERED') return 'not_registered'
      throw asError(result)
    },

    async transfer(reason: string) {
      const result = await send('transfer', { confirm: true, reason })
      if (!result.ok || statusOf(result.data) !== 'authorized') throw asError(result)
    },
  }
}
