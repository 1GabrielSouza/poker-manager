import { describe, expect, it } from 'vitest'

import { assertChipAmount, formatChips } from './chips'

describe('formatChips', () => {
  it('formata com separador de milhar pt-BR', () => {
    expect(formatChips(0)).toBe('0')
    expect(formatChips(25)).toBe('25')
    expect(formatChips(12_500)).toBe('12.500')
    expect(formatChips(1_000_000)).toBe('1.000.000')
  })

  it('rejeita valores que não são fichas válidas', () => {
    expect(() => formatChips(-1)).toThrow(RangeError)
    expect(() => formatChips(10.5)).toThrow(RangeError)
    expect(() => formatChips(Number.NaN)).toThrow(RangeError)
  })
})

describe('assertChipAmount', () => {
  it('aceita inteiros seguros não negativos', () => {
    expect(() => {
      assertChipAmount(0)
    }).not.toThrow()
    expect(() => {
      assertChipAmount(Number.MAX_SAFE_INTEGER)
    }).not.toThrow()
  })

  it('rejeita inteiros inseguros e infinito', () => {
    expect(() => {
      assertChipAmount(Number.MAX_SAFE_INTEGER + 1)
    }).toThrow(RangeError)
    expect(() => {
      assertChipAmount(Number.POSITIVE_INFINITY)
    }).toThrow(RangeError)
  })
})
