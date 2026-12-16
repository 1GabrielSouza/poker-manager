import { describe, expect, it } from 'vitest'

import { clearJoinToken, readJoinToken, saveJoinToken } from './join-token-cache'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
    data,
  }
}

const T1 = '11111111-1111-4111-8111-111111111111'
const T2 = '22222222-2222-4222-8222-222222222222'
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde'

describe('cache do token de entrada (reexibir o QR no dispositivo do organizador)', () => {
  it('guarda e lê o token por torneio', () => {
    const storage = memoryStorage()
    saveJoinToken(storage, T1, TOKEN)
    expect(readJoinToken(storage, T1)).toBe(TOKEN)
    expect(readJoinToken(storage, T2)).toBeNull()
  })

  it('novo QR substitui o anterior; limpar remove', () => {
    const storage = memoryStorage()
    saveJoinToken(storage, T1, TOKEN)
    const next = TOKEN.replace('A', 'Z')
    saveJoinToken(storage, T1, next)
    expect(readJoinToken(storage, T1)).toBe(next)
    clearJoinToken(storage, T1)
    expect(readJoinToken(storage, T1)).toBeNull()
  })

  it('ignora valor corrompido no armazenamento', () => {
    const storage = memoryStorage()
    saveJoinToken(storage, T1, TOKEN)
    for (const key of storage.data.keys()) storage.data.set(key, 'lixo')
    expect(readJoinToken(storage, T1)).toBeNull()
  })

  it('rejeita salvar token ou torneio inválidos', () => {
    const storage = memoryStorage()
    expect(() => {
      saveJoinToken(storage, 'x', TOKEN)
    }).toThrow()
    expect(() => {
      saveJoinToken(storage, T1, 'curto')
    }).toThrow()
  })
})
