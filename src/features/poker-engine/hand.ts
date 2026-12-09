/**
 * Ciclo de vida da mão: início, blinds, progressão das rodadas, showdown,
 * distribuição dos potes e eliminação. Opera sobre um rascunho já clonado.
 */
import { engineError, EngineInvariantError, must } from './errors.ts'
import { calculatePots, splitPot } from './pots.ts'
import { orderFromLeftOfButton, resolvePositions } from './seating.ts'
import {
  STREETS,
  type Chips,
  type EngineError,
  type EngineEvent,
  type HandSeat,
  type HandState,
  type PlayerId,
  type PlayerState,
  type TournamentState,
} from './types.ts'

export interface Context {
  state: TournamentState
  events: EngineEvent[]
}

export function playerFor(state: TournamentState, playerId: PlayerId): PlayerState {
  return must(
    state.players.find((p) => p.id === playerId),
    `jogador ${playerId}`,
  )
}

/** Move fichas do stack do jogador para a contribuição da rodada e da mão. */
export function commitChips(state: TournamentState, seat: HandSeat, amount: Chips): void {
  const player = playerFor(state, seat.playerId)
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > player.stack) {
    throw new EngineInvariantError(
      `contribuição inválida de ${String(amount)} para ${seat.playerId}`,
    )
  }
  player.stack -= amount
  seat.committedThisRound += amount
  seat.committedThisHand += amount
  if (player.stack === 0) {
    seat.status = 'all-in'
  }
}

export function needsAction(hand: HandState, seat: HandSeat): boolean {
  return seat.status === 'in' && (!seat.hasActed || seat.committedThisRound < hand.currentBet)
}

/**
 * A rodada termina quando todo jogador que ainda pode apostar já agiu e igualou
 * a maior aposta. Se só um jogador pode apostar (demais all-in), basta que ele
 * tenha igualado a maior aposta.
 */
export function isRoundComplete(hand: HandState): boolean {
  const canBet = hand.seats.filter((s) => s.status === 'in')
  if (canBet.length === 0) {
    return true
  }
  const [only] = canBet
  if (canBet.length === 1 && only) {
    return only.committedThisRound >= hand.currentBet
  }
  return canBet.every((seat) => !needsAction(hand, seat))
}

function nextActorAfter(hand: HandState, fromIndex: number): PlayerId | null {
  const count = hand.seats.length
  for (let step = 1; step <= count; step++) {
    const seat = hand.seats[(fromIndex + step) % count]
    if (seat && needsAction(hand, seat)) {
      return seat.playerId
    }
  }
  return null
}

function seatIndexOf(hand: HandState, playerId: PlayerId): number {
  const index = hand.seats.findIndex((s) => s.playerId === playerId)
  if (index < 0) {
    throw new EngineInvariantError(`assento de ${playerId} ausente`)
  }
  return index
}

// ---------------------------------------------------------------------------
// Início da mão
// ---------------------------------------------------------------------------

export function startHand(ctx: Context): void {
  const { state } = ctx
  const blinds = { ...must(state.config.blindLevels[state.blindLevelIndex], 'nível de blinds') }
  const positions = resolvePositions(state)
  const number = state.handsPlayed + 1

  const seats: HandSeat[] = state.players
    .filter((p) => p.status === 'active')
    .map((p) => ({
      playerId: p.id,
      stackAtStart: p.stack,
      committedThisRound: 0,
      committedThisHand: 0,
      status: 'in',
      hasActed: false,
      actedAtBet: 0,
    }))

  const hand: HandState = {
    number,
    phase: 'betting',
    street: 'preflop',
    blinds,
    ...positions,
    seats,
    // O valor a pagar é sempre o BB cheio, mesmo se o BB estiver curto (5.4).
    currentBet: blinds.bigBlind,
    minRaiseIncrement: blinds.bigBlind,
    actorPlayerId: null,
    pots: [],
  }

  state.hand = hand
  state.handsPlayed = number
  state.buttonPlayerId = positions.buttonPlayerId
  state.lastBigBlindPlayerId = positions.bigBlindPlayerId

  ctx.events.push({ type: 'HAND_STARTED', handNumber: number, ...positions, blinds })
  postBlind(ctx, hand, positions.smallBlindPlayerId, 'small', blinds.smallBlind)
  postBlind(ctx, hand, positions.bigBlindPlayerId, 'big', blinds.bigBlind)

  progressHand(ctx, seatIndexOf(hand, positions.bigBlindPlayerId))
}

function postBlind(
  ctx: Context,
  hand: HandState,
  playerId: PlayerId,
  blind: 'small' | 'big',
  size: Chips,
): void {
  const seat = must(hand.seats[seatIndexOf(hand, playerId)], 'assento do blind')
  const player = playerFor(ctx.state, playerId)
  const amount = Math.min(size, player.stack)
  commitChips(ctx.state, seat, amount)
  ctx.events.push({ type: 'BLIND_POSTED', playerId, blind, amount, allIn: player.stack === 0 })
}

// ---------------------------------------------------------------------------
// Progressão
// ---------------------------------------------------------------------------

/**
 * Chamado após cada ação (ou após os blinds). Decide se a mão terminou, se a
 * rodada terminou (avançando rua ou indo ao showdown) ou quem é o próximo.
 */
export function progressHand(ctx: Context, lastSeatIndex: number): void {
  const hand = must(ctx.state.hand, 'mão')
  const live = hand.seats.filter((s) => s.status !== 'folded')

  if (live.length === 1) {
    returnUncalledBet(ctx, hand)
    awardUncontested(ctx, hand, must(live[0], 'último jogador'))
    completeHand(ctx, hand)
    return
  }

  if (!isRoundComplete(hand)) {
    hand.actorPlayerId = must(nextActorAfter(hand, lastSeatIndex), 'próximo jogador')
    return
  }

  returnUncalledBet(ctx, hand)
  ctx.events.push({ type: 'BETTING_ROUND_COMPLETED', street: hand.street })

  const streetIndex = STREETS.indexOf(hand.street)
  if (hand.street === 'river') {
    startShowdown(ctx, hand)
    return
  }

  const canBet = hand.seats.filter((s) => s.status === 'in').length
  if (canBet <= 1) {
    ctx.events.push({ type: 'BOARD_RUNOUT', streets: STREETS.slice(streetIndex + 1) })
    hand.street = 'river'
    startShowdown(ctx, hand)
    return
  }

  hand.street = must(STREETS[streetIndex + 1], 'próxima rua')
  for (const seat of hand.seats) {
    seat.committedThisRound = 0
    seat.hasActed = false
    seat.actedAtBet = 0
  }
  hand.currentBet = 0
  hand.minRaiseIncrement = hand.blinds.bigBlind
  ctx.events.push({ type: 'STREET_STARTED', street: hand.street })

  const buttonIndex = seatIndexOf(hand, hand.buttonPlayerId)
  hand.actorPlayerId = must(nextActorAfter(hand, buttonIndex), 'primeiro a agir')
}

/** Devolve ao maior apostador o excedente que nenhum outro jogador cobriu (5.4). */
function returnUncalledBet(ctx: Context, hand: HandState): void {
  let top: HandSeat | undefined
  let secondHighest = 0
  for (const seat of hand.seats) {
    if (!top || seat.committedThisRound > top.committedThisRound) {
      if (top) {
        secondHighest = Math.max(secondHighest, top.committedThisRound)
      }
      top = seat
    } else {
      secondHighest = Math.max(secondHighest, seat.committedThisRound)
    }
  }
  if (!top) {
    return
  }
  const excess = top.committedThisRound - secondHighest
  if (excess <= 0) {
    return
  }
  const player = playerFor(ctx.state, top.playerId)
  top.committedThisRound -= excess
  top.committedThisHand -= excess
  player.stack += excess
  if (top.status === 'all-in') {
    top.status = 'in'
  }
  ctx.events.push({ type: 'UNCALLED_BET_RETURNED', playerId: top.playerId, amount: excess })
}

function totalCommitted(hand: HandState): Chips {
  return hand.seats.reduce((sum, seat) => sum + seat.committedThisHand, 0)
}

function awardUncontested(ctx: Context, hand: HandState, winner: HandSeat): void {
  const amount = totalCommitted(hand)
  playerFor(ctx.state, winner.playerId).stack += amount
  hand.pots = [{ amount, eligiblePlayerIds: [winner.playerId] }]
  ctx.events.push({
    type: 'POT_AWARDED',
    potIndex: 0,
    amount,
    shares: [{ playerId: winner.playerId, amount }],
  })
}

function startShowdown(ctx: Context, hand: HandState): void {
  hand.phase = 'showdown'
  hand.actorPlayerId = null
  hand.pots = calculatePots(
    hand.seats.map((seat) => ({
      playerId: seat.playerId,
      amount: seat.committedThisHand,
      folded: seat.status === 'folded',
    })),
  )
  ctx.events.push({ type: 'SHOWDOWN_STARTED', pots: structuredClone(hand.pots) })
}

// ---------------------------------------------------------------------------
// Showdown e encerramento
// ---------------------------------------------------------------------------

export function awardPots(ctx: Context, winners: readonly PlayerId[][]): EngineError | null {
  const hand = must(ctx.state.hand, 'mão')
  if (winners.length !== hand.pots.length) {
    return engineError(
      'INVALID_WINNERS',
      `Informe os vencedores de cada pote (${String(hand.pots.length)} potes).`,
    )
  }

  for (const [index, pot] of hand.pots.entries()) {
    const potWinners = must(winners[index], 'vencedores do pote')
    if (potWinners.length === 0) {
      return engineError('INVALID_WINNERS', `O pote ${String(index + 1)} precisa de vencedor.`)
    }
    if (new Set(potWinners).size !== potWinners.length) {
      return engineError('INVALID_WINNERS', `Vencedor repetido no pote ${String(index + 1)}.`)
    }
    const ineligible = potWinners.find((id) => !pot.eligiblePlayerIds.includes(id))
    if (ineligible !== undefined) {
      return engineError(
        'INVALID_WINNERS',
        `Jogador ${ineligible} não é elegível ao pote ${String(index + 1)}.`,
      )
    }
  }

  for (const [index, pot] of hand.pots.entries()) {
    const ordered = orderFromLeftOfButton(hand, must(winners[index], 'vencedores do pote'))
    const shares = splitPot(pot.amount, ordered, ctx.state.config.chipUnit)
    for (const share of shares) {
      playerFor(ctx.state, share.playerId).stack += share.amount
    }
    ctx.events.push({ type: 'POT_AWARDED', potIndex: index, amount: pot.amount, shares })
  }

  completeHand(ctx, hand)
  return null
}

function completeHand(ctx: Context, hand: HandState): void {
  const { state } = ctx
  hand.phase = 'complete'
  hand.actorPlayerId = null
  ctx.events.push({ type: 'HAND_COMPLETED', handNumber: hand.number })

  eliminateBustedPlayers(ctx, hand)

  const remaining = state.players.filter((p) => p.status === 'active')
  const [champion] = remaining
  if (remaining.length === 1 && champion) {
    champion.finishPosition = 1
    state.status = 'awaiting-confirmation'
    ctx.events.push({ type: 'TOURNAMENT_WINNER_DETERMINED', playerId: champion.id })
  }
}

/**
 * Elimina quem terminou a mão sem fichas. Entre eliminados na mesma mão, fica
 * melhor colocado quem começou a mão com mais fichas; iguais empatam (5.6).
 */
function eliminateBustedPlayers(ctx: Context, hand: HandState): void {
  const { state } = ctx
  const activeBefore = state.players.filter((p) => p.status === 'active').length
  const busted = state.players.filter((p) => p.status === 'active' && p.stack === 0)
  if (busted.length === 0) {
    return
  }

  const startingStack = (id: PlayerId) =>
    must(
      hand.seats.find((s) => s.playerId === id),
      `assento de ${id}`,
    ).stackAtStart
  busted.sort((a, b) => startingStack(b.id) - startingStack(a.id))

  const bestPosition = activeBefore - busted.length + 1
  for (const player of busted) {
    const tieIndex = busted.findIndex((p) => startingStack(p.id) === startingStack(player.id))
    player.status = 'eliminated'
    player.finishPosition = bestPosition + tieIndex
    player.eliminatedInHand = hand.number
    ctx.events.push({
      type: 'PLAYER_ELIMINATED',
      playerId: player.id,
      finishPosition: player.finishPosition,
      handNumber: hand.number,
    })
  }
}
