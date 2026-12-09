import type { EngineError, EngineErrorCode } from './types.ts'

export function engineError(code: EngineErrorCode, message: string): EngineError {
  return { code, message }
}

/**
 * Violação de invariante interna: indica bug no motor, não erro do usuário.
 * Erros de regra/entrada são retornados como `EngineError`, nunca lançados.
 */
export class EngineInvariantError extends Error {
  constructor(message: string) {
    super(`[poker-engine] Invariante violada: ${message}`)
    this.name = 'EngineInvariantError'
  }
}

export function must<T>(value: T | null | undefined, description: string): T {
  if (value === null || value === undefined) {
    throw new EngineInvariantError(`${description} ausente`)
  }
  return value
}

export function isChipAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}
