import { createTournament } from '@/features/poker-engine'

import type { CreateTournamentInput } from './api'

/** Modelo inicial editável (5.7): unidade 25, stack 10.000, níveis de 15 min. */
export const DEFAULT_FORM: CreateTournamentInput = {
  name: '',
  startingStack: 10_000,
  chipUnit: 25,
  levels: [
    [25, 50],
    [50, 100],
    [75, 150],
    [100, 200],
    [150, 300],
    [200, 400],
    [300, 600],
    [400, 800],
    [500, 1000],
    [700, 1400],
    [1000, 2000],
  ].map(([smallBlind = 0, bigBlind = 0]) => ({ smallBlind, bigBlind, durationMinutes: 15 })),
}

/**
 * Validação antes de enviar: as regras de fichas são as do próprio motor
 * (mesmo código do servidor); aqui só se somam as da interface.
 */
export function validateTournamentForm(
  form: CreateTournamentInput,
): { ok: true } | { ok: false; message: string } {
  if (form.name.trim() === '') return { ok: false, message: 'Informe o nome do torneio.' }
  if (form.name.trim().length > 80) return { ok: false, message: 'Nome com até 80 caracteres.' }
  if (
    form.levels.some(
      (l) =>
        !Number.isInteger(l.durationMinutes) || l.durationMinutes < 1 || l.durationMinutes > 240,
    )
  ) {
    return { ok: false, message: 'Cada nível precisa de duração entre 1 e 240 minutos.' }
  }
  const result = createTournament({
    name: form.name,
    startingStack: form.startingStack,
    chipUnit: form.chipUnit,
    blindLevels: form.levels.map(({ smallBlind, bigBlind }) => ({ smallBlind, bigBlind })),
  })
  return result.ok ? { ok: true } : { ok: false, message: result.error.message }
}
