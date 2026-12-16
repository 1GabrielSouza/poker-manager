import { describe, expect, it } from 'vitest'

import { DEVICE_ID_STORAGE_KEY, getOrCreateDeviceId } from './device-id'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    data,
  }
}

// Mesmo formato aceito pelo servidor (isDeviceId).
const SERVER_FORMAT = /^[A-Za-z0-9_-]{16,128}$/

describe('getOrCreateDeviceId', () => {
  it('gera um ID aleatório no formato aceito pelo servidor e o persiste', () => {
    const storage = memoryStorage()
    const id = getOrCreateDeviceId(storage)
    expect(id).toMatch(SERVER_FORMAT)
    expect(id.length).toBeGreaterThanOrEqual(40)
    expect(storage.data.get(DEVICE_ID_STORAGE_KEY)).toBe(id)
  })

  it('reutiliza o ID já salvo', () => {
    const storage = memoryStorage()
    const first = getOrCreateDeviceId(storage)
    expect(getOrCreateDeviceId(storage)).toBe(first)
  })

  it('substitui valor salvo inválido', () => {
    const storage = memoryStorage({ [DEVICE_ID_STORAGE_KEY]: 'x' })
    const id = getOrCreateDeviceId(storage)
    expect(id).toMatch(SERVER_FORMAT)
    expect(id).not.toBe('x')
  })

  it('IDs diferentes a cada dispositivo novo', () => {
    expect(getOrCreateDeviceId(memoryStorage())).not.toBe(getOrCreateDeviceId(memoryStorage()))
  })
})
