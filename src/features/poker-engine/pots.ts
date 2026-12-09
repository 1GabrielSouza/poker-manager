import type { Chips, HandState, PlayerId, Pot, PotShare } from './types.ts'

export interface Contribution {
  playerId: PlayerId
  amount: Chips
  folded: boolean
}

function sameMembers(a: readonly PlayerId[], b: readonly PlayerId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

/**
 * Calcula pote principal e side pots a partir das contribuições totais na mão.
 *
 * Cada nível de contribuição de um jogador ainda na mão fecha um pote; são
 * elegíveis os jogadores não desistentes que contribuíram até aquele nível.
 * Fichas de quem desistiu entram nos potes, mas não dão elegibilidade.
 * Potes consecutivos com os mesmos elegíveis são unidos.
 */
export function calculatePots(contributions: readonly Contribution[]): Pot[] {
  const live = contributions.filter((c) => !c.folded)
  const levels = [...new Set(live.map((c) => c.amount).filter((a) => a > 0))].sort((a, b) => a - b)
  if (levels.length === 0) {
    levels.push(0)
  }

  const pots: Pot[] = []
  let previous = 0
  levels.forEach((level, index) => {
    // O último nível absorve qualquer excedente (ex.: de quem desistiu).
    const cap = index === levels.length - 1 ? Number.POSITIVE_INFINITY : level
    const amount = contributions.reduce(
      (sum, c) => sum + Math.min(c.amount, cap) - Math.min(c.amount, previous),
      0,
    )
    const eligiblePlayerIds = live.filter((c) => c.amount >= level).map((c) => c.playerId)
    previous = level
    if (amount === 0) {
      return
    }
    const last = pots.at(-1)
    if (last && sameMembers(last.eligiblePlayerIds, eligiblePlayerIds)) {
      last.amount += amount
    } else {
      pots.push({ amount, eligiblePlayerIds })
    }
  })
  return pots
}

/** Potes da mão no estado atual (útil para exibir durante as apostas). */
export function getLivePots(hand: HandState): Pot[] {
  return calculatePots(
    hand.seats.map((seat) => ({
      playerId: seat.playerId,
      amount: seat.committedThisHand,
      folded: seat.status === 'folded',
    })),
  )
}

/**
 * Divide um pote entre vencedores já ordenados a partir do primeiro lugar à
 * esquerda do botão (CLAUDE.md 5.5).
 *
 * O pote é dividido em unidades da menor ficha; as unidades que sobram são
 * entregues uma a uma na ordem recebida. Um resto menor que a unidade (possível
 * quando há all-in com valor fora da unidade) vai para o primeiro da ordem.
 */
export function splitPot(
  amount: Chips,
  orderedWinners: readonly PlayerId[],
  chipUnit: Chips,
): PotShare[] {
  const count = orderedWinners.length
  const units = Math.floor(amount / chipUnit)
  const remainder = amount - units * chipUnit
  const base = Math.floor(units / count)
  const extraUnits = units % count

  return orderedWinners.map((playerId, index) => ({
    playerId,
    amount: base * chipUnit + (index < extraUnits ? chipUnit : 0) + (index === 0 ? remainder : 0),
  }))
}
