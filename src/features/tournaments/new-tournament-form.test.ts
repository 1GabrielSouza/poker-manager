import { describe, expect, it } from 'vitest'

import { createTournament } from '@/features/poker-engine'

import { DEFAULT_FORM as TEMPLATE, validateTournamentForm } from './new-tournament-form'

// O modelo vem sem nome (o organizador preenche).
const DEFAULT_FORM = { ...TEMPLATE, name: 'Sexta no clube' }

describe('modelo inicial de torneio', () => {
  it('é válido para o motor de poker', () => {
    const { levels, ...rest } = DEFAULT_FORM
    const result = createTournament({
      ...rest,
      blindLevels: levels.map(({ smallBlind, bigBlind }) => ({ smallBlind, bigBlind })),
    })
    expect(result.ok).toBe(true)
    expect(validateTournamentForm(DEFAULT_FORM)).toEqual({ ok: true })
  })

  it('tem níveis crescentes e duração definida', () => {
    for (const [index, level] of DEFAULT_FORM.levels.entries()) {
      expect(level.durationMinutes).toBeGreaterThan(0)
      const previous = DEFAULT_FORM.levels[index - 1]
      if (previous) expect(level.bigBlind).toBeGreaterThan(previous.bigBlind)
    }
  })
})

describe('validateTournamentForm', () => {
  it('usa as regras do motor (blind fora da unidade)', () => {
    const result = validateTournamentForm({
      ...DEFAULT_FORM,
      levels: [{ smallBlind: 30, bigBlind: 60, durationMinutes: 15 }],
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toMatch(/múltiplos de 25/)
  })

  it('exige nome e duração válida', () => {
    expect(validateTournamentForm({ ...DEFAULT_FORM, name: '  ' }).ok).toBe(false)
    expect(validateTournamentForm(TEMPLATE).ok).toBe(false)
    const badDuration = validateTournamentForm({
      ...DEFAULT_FORM,
      levels: [{ smallBlind: 25, bigBlind: 50, durationMinutes: 0 }],
    })
    expect(badDuration.ok).toBe(false)
  })
})
