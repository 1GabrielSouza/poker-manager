import { EngineInvariantError, must } from './errors.ts'
import type { HandState, PlayerId, PlayerState, TournamentState } from './types.ts'

/** Próximo jogador ativo no sentido horário, estritamente após `fromId`. */
export function nextActivePlayerId(players: readonly PlayerState[], fromId: PlayerId): PlayerId {
  const start = players.findIndex((p) => p.id === fromId)
  if (start < 0) {
    throw new EngineInvariantError(`jogador ${fromId} fora da mesa`)
  }
  for (let step = 1; step <= players.length; step++) {
    const candidate = players[(start + step) % players.length]
    if (candidate?.status === 'active') {
      return candidate.id
    }
  }
  throw new EngineInvariantError('nenhum jogador ativo')
}

export interface HandPositions {
  buttonPlayerId: PlayerId
  smallBlindPlayerId: PlayerId
  bigBlindPlayerId: PlayerId
}

/**
 * Botão móvel simplificado (CLAUDE.md 5.2 e 5.3):
 * - 1ª mão: botão escolhido no início do torneio.
 * - Demais: próximo jogador ativo após o botão anterior.
 * - 3+ jogadores: SB e BB são os dois ativos seguintes ao botão.
 * - Heads-up: o botão posta o SB; se o BB calculado tiver sido o BB da mão
 *   anterior, botão e BB são trocados para ninguém pagar BB duas vezes seguidas.
 */
export function resolvePositions(state: TournamentState): HandPositions {
  const active = state.players.filter((p) => p.status === 'active')
  const previousButton = must(state.buttonPlayerId, 'botão')
  let button =
    state.handsPlayed === 0 ? previousButton : nextActivePlayerId(state.players, previousButton)

  if (active.length === 2) {
    let bigBlind = must(
      active.find((p) => p.id !== button),
      'adversário no heads-up',
    ).id
    if (bigBlind === state.lastBigBlindPlayerId) {
      ;[button, bigBlind] = [bigBlind, button]
    }
    return { buttonPlayerId: button, smallBlindPlayerId: button, bigBlindPlayerId: bigBlind }
  }

  const smallBlind = nextActivePlayerId(state.players, button)
  const bigBlind = nextActivePlayerId(state.players, smallBlind)
  return { buttonPlayerId: button, smallBlindPlayerId: smallBlind, bigBlindPlayerId: bigBlind }
}

/** Ordena jogadores a partir do primeiro lugar à esquerda do botão (botão por último). */
export function orderFromLeftOfButton(hand: HandState, playerIds: readonly PlayerId[]): PlayerId[] {
  const count = hand.seats.length
  const buttonIndex = hand.seats.findIndex((s) => s.playerId === hand.buttonPlayerId)
  const distance = (id: PlayerId) => {
    const index = hand.seats.findIndex((s) => s.playerId === id)
    return (index - buttonIndex - 1 + count) % count
  }
  return [...playerIds].sort((a, b) => distance(a) - distance(b))
}
