import type { Chips, TournamentState } from './types.ts'

/**
 * Total de fichas no jogo: stacks + contribuições da mão ainda não distribuídas.
 * Deve ser constante durante todo o torneio (invariante de conservação).
 */
export function countChips(state: TournamentState): Chips {
  const stacks = state.players.reduce((sum, player) => sum + player.stack, 0)
  const hand = state.hand
  if (!hand || hand.phase === 'complete') {
    return stacks
  }
  return stacks + hand.seats.reduce((sum, seat) => sum + seat.committedThisHand, 0)
}
