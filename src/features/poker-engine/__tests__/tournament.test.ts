import { describe, expect, it } from 'vitest'

import {
  applyAction,
  createTournament,
  MAX_CHIP_AMOUNT,
  MAX_PLAYERS,
  type TournamentState,
} from '../index'
import {
  act,
  apply,
  applyAll,
  DEFAULT_LEVELS,
  deepFreeze,
  expectError,
  expectOk,
  handOf,
  ORG,
  setupTournament,
  startHand,
  stackOf,
} from './helpers'

describe('configuração do torneio', () => {
  const valid = { name: 'Sexta', startingStack: 1000, chipUnit: 5, blindLevels: DEFAULT_LEVELS }

  it('cria torneio em estado de preparação', () => {
    const result = createTournament(valid)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.status).toBe('setup')
      expect(result.state.players).toEqual([])
      expect(result.state.version).toBe(0)
    }
  })

  it.each([
    ['stack não inteiro', { ...valid, startingStack: 1000.5 }],
    ['stack zero', { ...valid, startingStack: 0 }],
    ['stack fora da unidade', { ...valid, startingStack: 1002 }],
    ['unidade inválida', { ...valid, chipUnit: 0 }],
    ['sem níveis', { ...valid, blindLevels: [] }],
    ['SB maior que BB', { ...valid, blindLevels: [{ smallBlind: 40, bigBlind: 20 }] }],
    ['blind fora da unidade', { ...valid, blindLevels: [{ smallBlind: 12, bigBlind: 25 }] }],
    ['blind negativo', { ...valid, blindLevels: [{ smallBlind: -10, bigBlind: 20 }] }],
    // Com 10 jogadores, o total de fichas precisa caber em inteiro seguro.
    ['stack acima do limite', { ...valid, startingStack: 1_000_000_000_005 }],
    [
      'blind acima do limite',
      { ...valid, blindLevels: [{ smallBlind: 10, bigBlind: 1_000_000_000_005 }] },
    ],
    ['nome vazio', { ...valid, name: '  ' }],
  ])('rejeita configuração inválida: %s', (_label, config) => {
    const result = createTournament(config)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_CONFIG')
    }
  })
})

it('aceita stack no limite máximo e o total com 10 jogadores é inteiro seguro', () => {
  const result = createTournament({
    name: 'Limite',
    startingStack: MAX_CHIP_AMOUNT,
    chipUnit: 5,
    blindLevels: [{ smallBlind: 10, bigBlind: 20 }],
  })
  expect(result.ok).toBe(true)
  expect(Number.isSafeInteger(MAX_CHIP_AMOUNT * MAX_PLAYERS)).toBe(true)
})

describe('participantes e início', () => {
  function emptyTournament(): TournamentState {
    const result = createTournament({
      name: 'Sexta',
      startingStack: 1000,
      chipUnit: 5,
      blindLevels: DEFAULT_LEVELS,
    })
    if (!result.ok) throw new Error(result.error.message)
    return result.state
  }

  it('adiciona e remove jogadores na preparação', () => {
    let state = emptyTournament()
    state = applyAll(state, [
      { type: 'ADD_PLAYER', playerId: 'A', name: 'Ana', by: ORG },
      { type: 'ADD_PLAYER', playerId: 'B', name: 'Bruno', by: ORG },
      { type: 'REMOVE_PLAYER', playerId: 'A', by: ORG },
    ])
    expect(state.players.map((p) => p.id)).toEqual(['B'])
  })

  it('rejeita jogador duplicado, nome vazio e mais de 10 jogadores', () => {
    let state = emptyTournament()
    state = apply(state, { type: 'ADD_PLAYER', playerId: 'A', name: 'Ana', by: ORG })
    expectError(
      applyAction(state, { type: 'ADD_PLAYER', playerId: 'A', name: 'Outra', by: ORG }),
      'DUPLICATE_PLAYER',
    )
    expectError(
      applyAction(state, { type: 'ADD_PLAYER', playerId: 'X', name: ' ', by: ORG }),
      'INVALID_INPUT',
    )
    for (let i = 1; i < 10; i++) {
      state = apply(state, { type: 'ADD_PLAYER', playerId: `P${i}`, name: `P${i}`, by: ORG })
    }
    expectError(
      applyAction(state, { type: 'ADD_PLAYER', playerId: 'P10', name: 'P10', by: ORG }),
      'TABLE_FULL',
    )
  })

  it('exige ao menos 2 jogadores e botão válido para iniciar', () => {
    let state = emptyTournament()
    state = apply(state, { type: 'ADD_PLAYER', playerId: 'A', name: 'Ana', by: ORG })
    expectError(
      applyAction(state, { type: 'START_TOURNAMENT', buttonPlayerId: 'A', by: ORG }),
      'NOT_ENOUGH_PLAYERS',
    )
    state = apply(state, { type: 'ADD_PLAYER', playerId: 'B', name: 'Bruno', by: ORG })
    expectError(
      applyAction(state, { type: 'START_TOURNAMENT', buttonPlayerId: 'Z', by: ORG }),
      'UNKNOWN_PLAYER',
    )
  })

  it('inicia com stacks iniciais e bloqueia mudanças de participantes', () => {
    const state = setupTournament({ players: ['A', 'B'] })
    expect(state.status).toBe('running')
    expect(state.players.every((p) => p.stack === 1000)).toBe(true)
    expectError(
      applyAction(state, { type: 'ADD_PLAYER', playerId: 'C', name: 'Carla', by: ORG }),
      'INVALID_STATE',
    )
    expectError(
      applyAction(state, { type: 'REMOVE_PLAYER', playerId: 'A', by: ORG }),
      'INVALID_STATE',
    )
  })
})

describe('pausa', () => {
  it('bloqueia ações enquanto pausado e libera ao retomar', () => {
    let state = startHand(setupTournament())
    state = apply(state, { type: 'PAUSE', by: ORG })
    expect(state.status).toBe('paused')
    expectError(applyAction(state, act.call('D')), 'INVALID_STATE')
    expectError(applyAction(state, { type: 'PAUSE', by: ORG }), 'INVALID_STATE')

    state = apply(state, { type: 'RESUME', by: ORG })
    expect(state.status).toBe('running')
    state = apply(state, act.call('D'))
    expect(stackOf(state, 'D')).toBe(980)
  })

  it('não inicia mão com torneio pausado', () => {
    let state = setupTournament()
    state = apply(state, { type: 'PAUSE', by: ORG })
    expectError(applyAction(state, { type: 'START_HAND', by: ORG }), 'INVALID_STATE')
  })
})

describe('progressão de blinds', () => {
  it('novo nível só vale a partir da próxima mão', () => {
    let state = startHand(setupTournament())
    state = apply(state, { type: 'SET_BLIND_LEVEL', levelIndex: 1, by: ORG })
    expect(handOf(state).blinds).toEqual({ smallBlind: 10, bigBlind: 20 })
    expect(state.blindLevelIndex).toBe(1)

    state = applyAll(state, [act.fold('D'), act.fold('A'), act.fold('B')])
    state = startHand(state)
    expect(handOf(state).blinds).toEqual({ smallBlind: 20, bigBlind: 40 })
    expect(handOf(state).currentBet).toBe(40)
  })

  it('rejeita nível inexistente', () => {
    const state = setupTournament()
    expectError(
      applyAction(state, { type: 'SET_BLIND_LEVEL', levelIndex: 3, by: ORG }),
      'INVALID_INPUT',
    )
  })
})

describe('versão, duplicidade e concorrência', () => {
  it('incrementa a versão a cada ação aceita', () => {
    const state = startHand(setupTournament())
    const next = apply(state, act.call('D'))
    expect(next.version).toBe(state.version + 1)
  })

  it('rejeita reenvio da mesma ação (versão esperada desatualizada)', () => {
    const state = startHand(setupTournament())
    const command = { ...act.call('D'), expectedVersion: state.version }
    const first = expectOk(applyAction(state, command))
    expectError(applyAction(first.state, command), 'STALE_STATE')
  })

  it('em ações concorrentes sobre a mesma versão, só a primeira é aceita', () => {
    const state = startHand(setupTournament())
    const fromPlayer = {
      ...act.call('D', { role: 'player', playerId: 'D' }),
      expectedVersion: state.version,
    }
    const fromOrganizer = { ...act.fold('D'), expectedVersion: state.version }
    const after = expectOk(applyAction(state, fromPlayer)).state
    expectError(applyAction(after, fromOrganizer), 'STALE_STATE')
    expect(stackOf(after, 'D')).toBe(980)
  })

  it('não modifica o estado recebido', () => {
    const state = deepFreeze(startHand(setupTournament()))
    const snapshot = structuredClone(state)
    expectOk(applyAction(state, act.raise('D', 60)))
    expect(state).toEqual(snapshot)
  })
})

describe('permissões', () => {
  it('jogador age por si mesmo', () => {
    const state = startHand(setupTournament())
    const result = expectOk(applyAction(state, act.call('D', { role: 'player', playerId: 'D' })))
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'PLAYER_ACTED', playerId: 'D', byOrganizer: false }),
    )
  })

  it('jogador não age por outro jogador', () => {
    const state = startHand(setupTournament())
    expectError(applyAction(state, act.call('D', { role: 'player', playerId: 'A' })), 'FORBIDDEN')
  })

  it('jogador não executa comandos administrativos', () => {
    const player = { role: 'player', playerId: 'A' } as const
    const state = setupTournament()
    expectError(applyAction(state, { type: 'START_HAND', by: player }), 'FORBIDDEN')
    expectError(applyAction(state, { type: 'PAUSE', by: player }), 'FORBIDDEN')
    expectError(
      applyAction(state, { type: 'SET_BLIND_LEVEL', levelIndex: 1, by: player }),
      'FORBIDDEN',
    )
  })

  it('organizador age por qualquer jogador e a ação fica marcada', () => {
    const state = startHand(setupTournament())
    const result = expectOk(applyAction(state, act.call('D')))
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'PLAYER_ACTED', playerId: 'D', byOrganizer: true }),
    )
  })
})
