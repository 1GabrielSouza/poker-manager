const chipFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/**
 * Garante que um valor de fichas é um inteiro seguro e não negativo.
 * Fichas nunca usam ponto flutuante (CLAUDE.md, seção 4).
 */
export function assertChipAmount(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Quantidade de fichas inválida: ${String(value)}`)
  }
}

/** Formata uma quantidade de fichas para exibição (ex.: 12500 → "12.500"). */
export function formatChips(value: number): string {
  assertChipAmount(value)
  return chipFormatter.format(value)
}
