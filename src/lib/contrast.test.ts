import { describe, expect, it } from 'vitest'

import { contrastRatio } from './contrast'

describe('contrastRatio', () => {
  it('calcula os extremos e é simétrico', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('#16a34a', '#ffffff')).toBeCloseTo(contrastRatio('#ffffff', '#16a34a'), 10)
  })

  it('confere valores de referência', () => {
    // Branco sobre o verde antigo do botão: reprovado em AA (3,30:1).
    expect(contrastRatio('#ffffff', '#16a34a')).toBeCloseTo(3.3, 2)
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })

  it('rejeita cores fora do formato #rrggbb', () => {
    expect(() => contrastRatio('verde', '#ffffff')).toThrow()
    expect(() => contrastRatio('#fff', '#ffffff')).toThrow()
  })
})
