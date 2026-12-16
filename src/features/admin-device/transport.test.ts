import { describe, expect, it, vi } from 'vitest'

import type { FunctionCallResult } from '@/lib/supabase'

import { createAdminDeviceTransport } from './transport'

const DEVICE = 'dispositivo-teste-0000000001'
const TOURNAMENT = '11111111-1111-4111-8111-111111111111'

function failure(status: number, code: string): FunctionCallResult {
  return { ok: false, status, code, message: code }
}

describe('createAdminDeviceTransport', () => {
  it('envia torneio, dispositivo e operação para a função admin-device', async () => {
    const call = vi.fn(() =>
      Promise.resolve<FunctionCallResult>({ ok: true, data: { status: 'authorized' } }),
    )
    const transport = createAdminDeviceTransport(TOURNAMENT, DEVICE, call)
    await expect(transport.register()).resolves.toBe('authorized')
    expect(call).toHaveBeenCalledWith('admin-device', {
      tournamentId: TOURNAMENT,
      deviceId: DEVICE,
      operation: 'register',
    })
  })

  it('traduz respostas da pulsação', async () => {
    const responses: FunctionCallResult[] = [
      { ok: true, data: { status: 'ok' } },
      failure(403, 'READ_ONLY_DEVICE'),
      failure(409, 'ADMIN_DEVICE_NOT_REGISTERED'),
    ]
    const call = vi.fn(() => Promise.resolve(responses.shift() ?? failure(500, 'INTERNAL')))
    const transport = createAdminDeviceTransport(TOURNAMENT, DEVICE, call)
    await expect(transport.heartbeat()).resolves.toBe('ok')
    await expect(transport.heartbeat()).resolves.toBe('read_only')
    await expect(transport.heartbeat()).resolves.toBe('not_registered')
  })

  it('erro inesperado do servidor vira exceção (tratado como falha de conexão)', async () => {
    const call = vi.fn(() => Promise.resolve(failure(500, 'INTERNAL')))
    const transport = createAdminDeviceTransport(TOURNAMENT, DEVICE, call)
    await expect(transport.heartbeat()).rejects.toThrow()
    await expect(transport.register()).rejects.toThrow()
  })

  it('transferência envia confirmação explícita e motivo', async () => {
    const call = vi.fn(() =>
      Promise.resolve<FunctionCallResult>({
        ok: true,
        data: { status: 'authorized', transferred: true },
      }),
    )
    const transport = createAdminDeviceTransport(TOURNAMENT, DEVICE, call)
    await transport.transfer('Tablet sem bateria')
    expect(call).toHaveBeenCalledWith('admin-device', {
      tournamentId: TOURNAMENT,
      deviceId: DEVICE,
      operation: 'transfer',
      confirm: true,
      reason: 'Tablet sem bateria',
    })
  })
})
