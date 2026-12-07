import { describe, expect, it } from 'vitest'

import {
  applyAction,
  countChips,
  getLegalActions,
  type EngineAction,
  type PlayerId,
  type TournamentState,
} from '../index'
import { act, ORG, setupTournament } from './helpers'

/** PRNG determinístico (mulberry32) para simulações reproduzíveis. */
function createRandom(seed: number) {
  let t = seed >>> 0
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => {
      const item = items[Math.floor(next() * items.length)]
      if (item === undefined) throw new Error('pick em lista vazia')
      return item
    },
  }
}

type Random = ReturnType<typeof createRandom>

function randomBettingAction(state: TournamentState, actor: PlayerId, rng: Random): EngineAction {
  const legal = getLegalActions(state, actor)
  if (!legal) throw new Error(`Sem ações legais para ${actor}`)
  const unit = state.config.chipUnit

  const options: EngineAction[] = [act.fold(actor)]
  if (legal.canCheck) options.push(act.check(actor), act.check(actor), act.check(actor))
  if (legal.canCall) options.push(act.call(actor), act.call(actor), act.call(actor))
  if (legal.canAllIn) options.push(act.allIn(actor))

  const sizeFor = () => {
    const steps = Math.floor((legal.maxTo - legal.minRaiseTo) / unit)
    return steps > 0 ? legal.minRaiseTo + rng.int(0, Math.min(steps, 20)) * unit : legal.maxTo
  }
  if (legal.canBet) options.push(act.bet(actor, sizeFor()))
  if (legal.canRaise) options.push(act.raise(actor, sizeFor()))

  return rng.pick(options)
}

function randomAward(state: TournamentState, rng: Random): EngineAction {
  const pots = state.hand?.pots ?? []
  const winners = pots.map((pot) => {
    const shuffled = [...pot.eligiblePlayerIds].sort(() => rng.next() - 0.5)
    return shuffled.slice(0, rng.next() < 0.8 ? 1 : rng.int(1, shuffled.length))
  })
  return { type: 'AWARD_POTS', winners, by: ORG }
}

function assertInvariants(state: TournamentState, expectedTotal: number) {
  expect(countChips(state)).toBe(expectedTotal)
  for (const player of state.players) {
    expect(Number.isSafeInteger(player.stack)).toBe(true)
    expect(player.stack).toBeGreaterThanOrEqual(0)
  }
  const hand = state.hand
  if (hand) {
    for (const seat of hand.seats) {
      expect(Number.isSafeInteger(seat.committedThisHand)).toBe(true)
      expect(seat.committedThisRound).toBeGreaterThanOrEqual(0)
      expect(seat.committedThisRound).toBeLessThanOrEqual(seat.committedThisHand)
    }
    if (hand.phase === 'showdown') {
      const potTotal = hand.pots.reduce((sum, pot) => sum + pot.amount, 0)
      const committed = hand.seats.reduce((sum, seat) => sum + seat.committedThisHand, 0)
      expect(potTotal).toBe(committed)
    }
  }
}

function simulate(seed: number) {
  const rng = createRandom(seed)
  const playerCount = rng.int(2, 10)
  const players = Array.from({ length: playerCount }, (_, i) => `P${i + 1}`)
  const chipUnit = rng.pick([1, 5, 25])
  const stacks = Object.fromEntries(players.map((id) => [id, rng.int(1, 60) * chipUnit * 10]))

  let state = setupTournament({
    players,
    chipUnit,
    startingStack: chipUnit * 100,
    blindLevels: [
      { smallBlind: chipUnit, bigBlind: chipUnit * 2 },
      { smallBlind: chipUnit * 2, bigBlind: chipUnit * 4 },
      { smallBlind: chipUnit * 5, bigBlind: chipUnit * 10 },
      { smallBlind: chipUnit * 10, bigBlind: chipUnit * 20 },
    ],
    button: rng.pick(players),
    stacks,
  })
  const total = countChips(state)
  let previousBigBlind: PlayerId | null = null
  let hands = 0

  for (let step = 0; step < 20_000 && state.status === 'running'; step++) {
    const hand = state.hand
    let action: EngineAction
    if (!hand || hand.phase === 'complete') {
      if (hands > 0 && hands % 15 === 0 && state.blindLevelIndex < 3) {
        action = { type: 'SET_BLIND_LEVEL', levelIndex: state.blindLevelIndex + 1, by: ORG }
      } else {
        action = { type: 'START_HAND', by: ORG }
      }
    } else if (hand.phase === 'showdown') {
      action = randomAward(state, rng)
    } else {
      const actor = hand.actorPlayerId
      if (!actor) throw new Error('Fase de apostas sem jogador da vez')
      action = randomBettingAction(state, actor, rng)
    }

    const result = applyAction(state, action)
    if (!result.ok) {
      throw new Error(
        `seed ${seed}, passo ${step}: ação legal rejeitada ${action.type} → ${result.error.code}: ${result.error.message}`,
      )
    }
    state = result.state
    assertInvariants(state, total)

    if (action.type === 'START_HAND' && state.hand) {
      hands++
      expect(state.hand.bigBlindPlayerId).not.toBe(previousBigBlind)
      previousBigBlind = state.hand.bigBlindPlayerId
    }
  }

  return { state, total, hands }
}

describe('invariante de conservação de fichas (simulação)', () => {
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1)

  it.each(seeds)('seed %i: fichas conservadas, inteiras e não negativas em toda ação', (seed) => {
    const { state, total } = simulate(seed)
    assertInvariants(state, total)
  })

  it('torneios simulados terminam com um único vencedor detendo todas as fichas', () => {
    let finished = 0
    for (const seed of seeds) {
      const { state, total } = simulate(seed)
      if (state.status !== 'awaiting-confirmation') continue
      finished++
      const active = state.players.filter((p) => p.status === 'active')
      expect(active).toHaveLength(1)
      expect(active[0]?.stack).toBe(total)
      expect(active[0]?.finishPosition).toBe(1)
      const positions = state.players.map((p) => p.finishPosition)
      expect(positions.every((p) => p !== null)).toBe(true)
    }
    expect(finished).toBeGreaterThan(seeds.length / 2)
  })
})
