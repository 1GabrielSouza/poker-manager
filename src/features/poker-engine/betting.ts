/**
 * Validação e aplicação das ações de aposta: Check, Call, Bet, Raise, Fold e
 * All-in (CLAUDE.md 5.4).
 */
import { engineError, must } from './errors.ts'
import { commitChips, playerFor, progressHand, type Context } from './hand.ts'
import type {
  ActedAs,
  BettingAction,
  Chips,
  EngineError,
  HandSeat,
  HandState,
  LegalActions,
  PlayerState,
  TournamentState,
} from './types.ts'

interface Analysis extends LegalActions {
  /** O jogador pode aumentar (não agiu, ou enfrenta ao menos um aumento completo). */
  reopened: boolean
  /** Existe outro jogador capaz de responder a um aumento. */
  opponentCanRespond: boolean
}

function analyze(hand: HandState, seat: HandSeat, player: PlayerState): Analysis {
  const stack = player.stack
  const toCall = Math.max(0, hand.currentBet - seat.committedThisRound)
  const maxTo = seat.committedThisRound + stack
  const opponentCanRespond = hand.seats.some((s) => s !== seat && s.status === 'in')
  const reopened = !seat.hasActed || hand.currentBet - seat.actedAtBet >= hand.minRaiseIncrement
  const canAggress = stack > 0 && opponentCanRespond && reopened && maxTo > hand.currentBet

  return {
    playerId: player.id,
    canFold: true,
    canCheck: toCall === 0,
    canCall: toCall > 0 && stack > 0,
    callAmount: Math.min(toCall, stack),
    canBet: hand.currentBet === 0 && canAggress,
    canRaise: hand.currentBet > 0 && canAggress,
    canAllIn: stack > 0 && (maxTo <= hand.currentBet || canAggress),
    minRaiseTo: Math.min(hand.currentBet + hand.minRaiseIncrement, maxTo),
    maxTo,
    reopened,
    opponentCanRespond,
  }
}

/** Ações disponíveis para o jogador, ou `null` se não for a vez dele. */
export function getLegalActions(state: TournamentState, playerId: string): LegalActions | null {
  const hand = state.hand
  if (state.status !== 'running' || hand?.phase !== 'betting' || hand.actorPlayerId !== playerId) {
    return null
  }
  const seat = hand.seats.find((s) => s.playerId === playerId)
  const player = state.players.find((p) => p.id === playerId)
  if (!seat || !player) {
    return null
  }
  const analysis = analyze(hand, seat, player)
  return {
    playerId: analysis.playerId,
    canFold: analysis.canFold,
    canCheck: analysis.canCheck,
    canCall: analysis.canCall,
    callAmount: analysis.callAmount,
    canBet: analysis.canBet,
    canRaise: analysis.canRaise,
    canAllIn: analysis.canAllIn,
    minRaiseTo: analysis.minRaiseTo,
    maxTo: analysis.maxTo,
  }
}

export function applyBettingAction(
  ctx: Context,
  action: BettingAction,
  byOrganizer: boolean,
): EngineError | null {
  const { state } = ctx
  if (state.status !== 'running') {
    return engineError(
      'INVALID_STATE',
      state.status === 'paused' ? 'O torneio está pausado.' : 'O torneio não está em andamento.',
    )
  }
  const hand = state.hand
  if (hand?.phase !== 'betting') {
    return engineError('INVALID_STATE', 'Não há rodada de apostas em andamento.')
  }
  if (hand.actorPlayerId !== action.playerId) {
    return engineError('NOT_YOUR_TURN', 'Não é a vez deste jogador.')
  }

  const seatIndex = hand.seats.findIndex((s) => s.playerId === action.playerId)
  const seat = must(hand.seats[seatIndex], 'assento do jogador da vez')
  const player = playerFor(state, action.playerId)
  const legal = analyze(hand, seat, player)

  const record = (acted: ActedAs, amount: Chips, incomplete = false) => {
    ctx.events.push({
      type: 'PLAYER_ACTED',
      playerId: player.id,
      action: acted,
      amount,
      totalInRound: seat.committedThisRound,
      allIn: player.stack === 0 && acted !== 'fold',
      incomplete,
      byOrganizer,
    })
  }

  const call = () => {
    const amount = legal.callAmount
    commitChips(state, seat, amount)
    seat.hasActed = true
    seat.actedAtBet = hand.currentBet
    record('call', amount)
  }

  const aggress = (to: Chips): EngineError | null => {
    if (!Number.isSafeInteger(to) || to <= 0) {
      return engineError('INVALID_AMOUNT', 'Informe um valor inteiro positivo de fichas.')
    }
    if (to > legal.maxTo) {
      return engineError(
        'INSUFFICIENT_CHIPS',
        `Valor acima das fichas disponíveis (máximo ${legal.maxTo}).`,
      )
    }
    if (!legal.reopened) {
      return engineError(
        'BETTING_NOT_REOPENED',
        'O all-in anterior não completou um aumento: só é possível pagar ou desistir.',
      )
    }
    if (!legal.opponentCanRespond) {
      return engineError('ILLEGAL_ACTION', 'Nenhum adversário pode responder a um aumento.')
    }
    const isAllIn = to === legal.maxTo
    const unit = state.config.chipUnit
    if (!isAllIn && to % unit !== 0) {
      return engineError('INVALID_AMOUNT', `O valor deve ser múltiplo de ${unit}.`)
    }
    const minimum = hand.currentBet + hand.minRaiseIncrement
    if (to <= hand.currentBet || (!isAllIn && to < minimum)) {
      return engineError('BELOW_MINIMUM', `O valor mínimo é ${minimum}.`)
    }

    const kind: ActedAs = hand.currentBet === 0 ? 'bet' : 'raise'
    const increment = to - hand.currentBet
    const complete = increment >= hand.minRaiseIncrement
    if (complete) {
      hand.minRaiseIncrement = increment
    }
    const added = to - seat.committedThisRound
    commitChips(state, seat, added)
    hand.currentBet = to
    seat.hasActed = true
    seat.actedAtBet = to
    record(kind, added, !complete)
    return null
  }

  let error: EngineError | null = null
  switch (action.type) {
    case 'FOLD':
      seat.status = 'folded'
      seat.hasActed = true
      record('fold', 0)
      break
    case 'CHECK':
      if (!legal.canCheck) {
        return engineError('ILLEGAL_ACTION', 'Há aposta a pagar: não é possível dar Check.')
      }
      seat.hasActed = true
      seat.actedAtBet = hand.currentBet
      record('check', 0)
      break
    case 'CALL':
      if (!legal.canCall) {
        return engineError('ILLEGAL_ACTION', 'Não há aposta a pagar: use Check.')
      }
      call()
      break
    case 'BET':
      if (hand.currentBet > 0) {
        return engineError('ILLEGAL_ACTION', 'Já existe aposta nesta rodada: use Raise.')
      }
      error = aggress(action.amount)
      break
    case 'RAISE':
      if (hand.currentBet === 0) {
        return engineError('ILLEGAL_ACTION', 'Não há aposta para aumentar: use Bet.')
      }
      error = aggress(action.to)
      break
    case 'ALL_IN':
      if (player.stack === 0) {
        return engineError('ILLEGAL_ACTION', 'O jogador não tem fichas.')
      }
      if (legal.maxTo <= hand.currentBet) {
        call()
      } else {
        error = aggress(legal.maxTo)
      }
      break
  }
  if (error) {
    return error
  }

  progressHand(ctx, seatIndex)
  return null
}
