import { expect } from 'vitest'

import {
  applyAction,
  createTournament,
  type Actor,
  type BlindLevel,
  type EngineAction,
  type EngineErrorCode,
  type EngineResult,
  type EngineSuccess,
  type HandSeat,
  type HandState,
  type PlayerId,
  type PlayerState,
  type TournamentState,
} from '../index'

export const ORG: Actor = { role: 'organizer' }

export const DEFAULT_LEVELS: BlindLevel[] = [
  { smallBlind: 10, bigBlind: 20 },
  { smallBlind: 20, bigBlind: 40 },
  { smallBlind: 50, bigBlind: 100 },
]

export function expectOk(result: EngineResult): EngineSuccess {
  if (!result.ok) {
    throw new Error(`Esperava sucesso, recebeu ${result.error.code}: ${result.error.message}`)
  }
  return result
}

export function expectError(result: EngineResult, code: EngineErrorCode): void {
  expect(result.ok).toBe(false)
  if (!result.ok) {
    expect(result.error.code).toBe(code)
  }
}

export function apply(state: TournamentState, action: EngineAction): TournamentState {
  return expectOk(applyAction(state, action)).state
}

export function applyAll(state: TournamentState, actions: EngineAction[]): TournamentState {
  return actions.reduce(apply, state)
}

export interface SetupOptions {
  players?: PlayerId[]
  startingStack?: number
  chipUnit?: number
  blindLevels?: BlindLevel[]
  button?: PlayerId
  /** Sobrescreve stacks após o início (apenas para montar cenários de teste). */
  stacks?: Record<PlayerId, number>
}

export function setupTournament(options: SetupOptions = {}): TournamentState {
  const players = options.players ?? ['A', 'B', 'C', 'D']
  const created = createTournament({
    name: 'Torneio de teste',
    startingStack: options.startingStack ?? 1000,
    chipUnit: options.chipUnit ?? 5,
    blindLevels: options.blindLevels ?? DEFAULT_LEVELS,
  })
  if (!created.ok) {
    throw new Error(created.error.message)
  }

  let state = created.state
  for (const id of players) {
    state = apply(state, { type: 'ADD_PLAYER', playerId: id, name: `Jogador ${id}`, by: ORG })
  }
  state = apply(state, {
    type: 'START_TOURNAMENT',
    buttonPlayerId: options.button ?? players[0] ?? '',
    by: ORG,
  })

  const stacks = options.stacks
  if (stacks) {
    state = structuredClone(state)
    for (const player of state.players) {
      const stack = stacks[player.id]
      if (stack !== undefined) {
        player.stack = stack
      }
    }
  }
  return state
}

export function startHand(state: TournamentState): TournamentState {
  return apply(state, { type: 'START_HAND', by: ORG })
}

export const act = {
  check: (playerId: PlayerId, by: Actor = ORG): EngineAction => ({ type: 'CHECK', playerId, by }),
  call: (playerId: PlayerId, by: Actor = ORG): EngineAction => ({ type: 'CALL', playerId, by }),
  fold: (playerId: PlayerId, by: Actor = ORG): EngineAction => ({ type: 'FOLD', playerId, by }),
  allIn: (playerId: PlayerId, by: Actor = ORG): EngineAction => ({ type: 'ALL_IN', playerId, by }),
  bet: (playerId: PlayerId, amount: number, by: Actor = ORG): EngineAction => ({
    type: 'BET',
    playerId,
    amount,
    by,
  }),
  raise: (playerId: PlayerId, to: number, by: Actor = ORG): EngineAction => ({
    type: 'RAISE',
    playerId,
    to,
    by,
  }),
  award: (winners: PlayerId[][]): EngineAction => ({ type: 'AWARD_POTS', winners, by: ORG }),
}

export function handOf(state: TournamentState): HandState {
  if (!state.hand) {
    throw new Error('Nenhuma mão em andamento')
  }
  return state.hand
}

export function playerOf(state: TournamentState, id: PlayerId): PlayerState {
  const player = state.players.find((p) => p.id === id)
  if (!player) {
    throw new Error(`Jogador ${id} não encontrado`)
  }
  return player
}

export function stackOf(state: TournamentState, id: PlayerId): number {
  return playerOf(state, id).stack
}

export function seatOf(state: TournamentState, id: PlayerId): HandSeat {
  const seat = handOf(state).seats.find((s) => s.playerId === id)
  if (!seat) {
    throw new Error(`Assento de ${id} não encontrado`)
  }
  return seat
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value)
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key])
    }
  }
  return value
}
