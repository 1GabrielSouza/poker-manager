/**
 * Identificador deste dispositivo (CLAUDE.md 5.8). Gerado uma vez e guardado
 * localmente; o servidor armazena apenas o hash. Não é segredo de login: só
 * distingue o dispositivo autorizado dos demais aparelhos do organizador.
 */
export const DEVICE_ID_STORAGE_KEY = 'poker-manager:device-id'

const VALID_DEVICE_ID = /^[A-Za-z0-9_-]{16,128}$/

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>

export function getOrCreateDeviceId(storage: KeyValueStorage): string {
  const stored = storage.getItem(DEVICE_ID_STORAGE_KEY)
  if (stored && VALID_DEVICE_ID.test(stored)) {
    return stored
  }
  const id = randomDeviceId()
  storage.setItem(DEVICE_ID_STORAGE_KEY, id)
  return id
}

function randomDeviceId(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
