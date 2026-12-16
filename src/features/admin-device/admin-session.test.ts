import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AdminDeviceSession,
  HEARTBEAT_INTERVAL_MS,
  OFFLINE_AUTHORITY_AFTER_MS,
  type AdminDeviceTransport,
  type AdminSessionStatus,
} from './admin-session'

type HeartbeatResult = Awaited<ReturnType<AdminDeviceTransport['heartbeat']>>

function transport(
  overrides: Partial<{
    register: () => Promise<'authorized' | 'read_only'>
    heartbeat: () => Promise<HeartbeatResult>
  }> = {},
) {
  return {
    register: vi.fn(overrides.register ?? (() => Promise.resolve('authorized' as const))),
    heartbeat: vi.fn(overrides.heartbeat ?? (() => Promise.resolve('ok' as const))),
  }
}

const networkError = () => Promise.reject(new TypeError('Failed to fetch'))

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
}

describe('AdminDeviceSession', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T20:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('usa os limiares aprovados (5.8)', () => {
    expect(HEARTBEAT_INTERVAL_MS).toBe(5_000)
    expect(OFFLINE_AUTHORITY_AFTER_MS).toBe(15_000)
  })

  it('registra o dispositivo, fica online e pulsa a cada 5 s', async () => {
    const t = transport()
    const session = new AdminDeviceSession(t)
    await session.start()
    expect(t.register).toHaveBeenCalledTimes(1)
    expect(session.status.kind).toBe('online')

    await advance(HEARTBEAT_INTERVAL_MS * 3)
    expect(t.heartbeat).toHaveBeenCalledTimes(3)
    expect(session.status.kind).toBe('online')
    session.stop()
  })

  it('dispositivo não autorizado fica somente leitura e não pulsa', async () => {
    const t = transport({ register: () => Promise.resolve('read_only') })
    const session = new AdminDeviceSession(t)
    await session.start()
    expect(session.status.kind).toBe('read-only')
    await advance(HEARTBEAT_INTERVAL_MS * 4)
    expect(t.heartbeat).not.toHaveBeenCalled()
  })

  it('falhas de rede: reconectando antes de 15 s, autoridade offline a partir de 15 s', async () => {
    const t = transport({ heartbeat: networkError })
    const session = new AdminDeviceSession(t)
    await session.start()

    await advance(5_000) // 5 s sem pulsação aceita
    expect(session.status.kind).toBe('reconnecting')
    await advance(5_000) // 10 s
    expect(session.status.kind).toBe('reconnecting')
    await advance(5_000) // 15 s
    expect(session.status.kind).toBe('offline-authority')
    session.stop()
  })

  it('volta a ficar online quando a pulsação é aceita de novo', async () => {
    let online = false
    const t = transport({ heartbeat: () => (online ? Promise.resolve('ok') : networkError()) })
    const session = new AdminDeviceSession(t)
    await session.start()
    await advance(15_000)
    expect(session.status.kind).toBe('offline-authority')

    online = true
    await advance(5_000)
    expect(session.status.kind).toBe('online')
    session.stop()
  })

  it('requisição travada não impede a autoridade offline nem gera chamadas sobrepostas', async () => {
    const t = transport({ heartbeat: () => new Promise<HeartbeatResult>(() => undefined) })
    const session = new AdminDeviceSession(t)
    await session.start()
    await advance(20_000)
    expect(t.heartbeat).toHaveBeenCalledTimes(1)
    expect(session.status.kind).toBe('offline-authority')
    session.stop()
  })

  it.each(['read_only', 'not_registered'] as const)(
    'servidor responde %s: dispositivo revogado e pulsação para',
    async (answer) => {
      const t = transport({ heartbeat: () => Promise.resolve(answer) })
      const session = new AdminDeviceSession(t)
      await session.start()
      await advance(5_000)
      expect(session.status.kind).toBe('revoked')
      await advance(20_000)
      expect(t.heartbeat).toHaveBeenCalledTimes(1)
    },
  )

  it('sem registro confirmado, nunca assume autoridade offline e tenta registrar de novo', async () => {
    let reachable = false
    const t = transport({
      register: () => (reachable ? Promise.resolve('authorized') : networkError()),
    })
    const session = new AdminDeviceSession(t)
    await session.start()
    expect(session.status.kind).toBe('unregistered')

    await advance(30_000)
    expect(session.status.kind).toBe('unregistered')
    expect(t.heartbeat).not.toHaveBeenCalled()

    reachable = true
    await advance(5_000)
    expect(session.status.kind).toBe('online')
    session.stop()
  })

  it('notifica assinantes e para ao cancelar', async () => {
    const t = transport({ heartbeat: networkError })
    const session = new AdminDeviceSession(t)
    const seen: AdminSessionStatus['kind'][] = []
    const unsubscribe = session.subscribe((status) => seen.push(status.kind))
    await session.start()
    await advance(5_000)
    unsubscribe()
    await advance(10_000)
    expect(seen).toEqual(['registering', 'online', 'reconnecting'])

    session.stop()
    const calls = t.heartbeat.mock.calls.length
    await advance(20_000)
    expect(t.heartbeat.mock.calls.length).toBe(calls)
  })
})
