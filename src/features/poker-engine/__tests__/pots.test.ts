import { describe, expect, it } from 'vitest'

import { applyAction, calculatePots, splitPot } from '../index'
import {
  act,
  apply,
  applyAll,
  expectError,
  expectOk,
  handOf,
  setupTournament,
  stackOf,
  startHand,
} from './helpers'

describe('calculatePots', () => {
  it('um único pote quando todos contribuem igualmente', () => {
    expect(
      calculatePots([
        { playerId: 'A', amount: 100, folded: false },
        { playerId: 'B', amount: 100, folded: false },
      ]),
    ).toEqual([{ amount: 200, eligiblePlayerIds: ['A', 'B'] }])
  })

  it('cria pote principal e side pots por nível de all-in', () => {
    expect(
      calculatePots([
        { playerId: 'A', amount: 600, folded: false },
        { playerId: 'B', amount: 100, folded: false },
        { playerId: 'C', amount: 300, folded: false },
        { playerId: 'D', amount: 600, folded: false },
      ]),
    ).toEqual([
      { amount: 400, eligiblePlayerIds: ['A', 'B', 'C', 'D'] },
      { amount: 600, eligiblePlayerIds: ['A', 'C', 'D'] },
      { amount: 600, eligiblePlayerIds: ['A', 'D'] },
    ])
  })

  it('fichas de quem desistiu ficam no pote, mas ele não é elegível', () => {
    expect(
      calculatePots([
        { playerId: 'A', amount: 200, folded: false },
        { playerId: 'B', amount: 50, folded: true },
        { playerId: 'C', amount: 200, folded: false },
      ]),
    ).toEqual([{ amount: 450, eligiblePlayerIds: ['A', 'C'] }])
  })

  it('jogador que desistiu com mais fichas que um all-in alimenta o side pot', () => {
    expect(
      calculatePots([
        { playerId: 'A', amount: 100, folded: false },
        { playerId: 'B', amount: 300, folded: true },
        { playerId: 'C', amount: 400, folded: false },
      ]),
    ).toEqual([
      { amount: 300, eligiblePlayerIds: ['A', 'C'] },
      { amount: 500, eligiblePlayerIds: ['C'] },
    ])
  })
})

describe('splitPot', () => {
  it('divide igualmente quando possível', () => {
    expect(splitPot(200, ['A', 'B'], 5)).toEqual([
      { playerId: 'A', amount: 100 },
      { playerId: 'B', amount: 100 },
    ])
  })

  it('fichas ímpares vão uma a uma na ordem recebida (a partir da esquerda do botão)', () => {
    expect(splitPot(75, ['A', 'B'], 5)).toEqual([
      { playerId: 'A', amount: 40 },
      { playerId: 'B', amount: 35 },
    ])
    expect(splitPot(100, ['A', 'B', 'C'], 25)).toEqual([
      { playerId: 'A', amount: 50 },
      { playerId: 'B', amount: 25 },
      { playerId: 'C', amount: 25 },
    ])
  })

  it('resto menor que a unidade (de all-ins) vai para o primeiro da ordem', () => {
    expect(splitPot(77, ['A', 'B'], 5)).toEqual([
      { playerId: 'A', amount: 42 },
      { playerId: 'B', amount: 35 },
    ])
  })
})

describe('side pots e distribuição na mão', () => {
  // A (botão) 1000, B (SB) 100, C (BB) 300, D (UTG) 600
  function ladder() {
    let state = startHand(setupTournament({ stacks: { B: 100, C: 300, D: 600 } }))
    state = applyAll(state, [act.allIn('D'), act.call('A'), act.allIn('B'), act.allIn('C')])
    return state
  }

  it('monta potes com elegibilidade por contribuição', () => {
    const hand = handOf(ladder())
    expect(hand.phase).toBe('showdown')
    expect(hand.pots).toEqual([
      { amount: 400, eligiblePlayerIds: ['A', 'B', 'C', 'D'] },
      { amount: 600, eligiblePlayerIds: ['A', 'C', 'D'] },
      { amount: 600, eligiblePlayerIds: ['A', 'D'] },
    ])
  })

  it('distribui cada pote ao vencedor confirmado', () => {
    const state = apply(ladder(), act.award([['B'], ['C'], ['D']]))
    expect(stackOf(state, 'A')).toBe(400)
    expect(stackOf(state, 'B')).toBe(400)
    expect(stackOf(state, 'C')).toBe(600)
    expect(stackOf(state, 'D')).toBe(600)
    expect(handOf(state).phase).toBe('complete')
  })

  it('o mesmo jogador pode ganhar todos os potes', () => {
    const state = apply(ladder(), act.award([['A'], ['A'], ['A']]))
    expect(stackOf(state, 'A')).toBe(2000)
  })

  it('valida a lista de vencedores', () => {
    const state = ladder()
    expectError(applyAction(state, act.award([['A']])), 'INVALID_WINNERS')
    expectError(applyAction(state, act.award([['A'], [], ['A']])), 'INVALID_WINNERS')
    expectError(applyAction(state, act.award([['A'], ['B'], ['A']])), 'INVALID_WINNERS')
    expectError(applyAction(state, act.award([['A', 'A'], ['A'], ['A']])), 'INVALID_WINNERS')
    expectError(applyAction(state, act.award([['Z'], ['A'], ['A']])), 'INVALID_WINNERS')
  })

  it('só o organizador confirma vencedores', () => {
    const state = ladder()
    expectError(
      applyAction(state, {
        type: 'AWARD_POTS',
        winners: [['A'], ['A'], ['A']],
        by: { role: 'player', playerId: 'A' },
      }),
      'FORBIDDEN',
    )
  })
})

describe('fold e elegibilidade', () => {
  it('jogador que desistiu não pode receber o pote', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.raise('D', 100), act.call('A'), act.fold('B'), act.fold('C')])
    for (let i = 0; i < 3; i++) {
      state = applyAll(state, [act.check('D'), act.check('A')])
    }
    expect(handOf(state).pots).toEqual([{ amount: 230, eligiblePlayerIds: ['A', 'D'] }])
    expectError(applyAction(state, act.award([['B']])), 'INVALID_WINNERS')
  })
})

describe('split pot', () => {
  it('divide o pote entre vencedores e entrega fichas ímpares a partir da esquerda do botão', () => {
    // Pote de 70 (14 unidades de 5) dividido entre A (botão), C e D.
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.call('A'), act.fold('B'), act.check('C')])
    for (let i = 0; i < 3; i++) {
      state = applyAll(state, [act.check('C'), act.check('D'), act.check('A')])
    }
    expect(handOf(state).pots).toEqual([{ amount: 70, eligiblePlayerIds: ['A', 'C', 'D'] }])

    const result = expectOk(applyAction(state, act.award([['A', 'D', 'C']])))
    expect(result.events).toContainEqual({
      type: 'POT_AWARDED',
      potIndex: 0,
      amount: 70,
      shares: [
        { playerId: 'C', amount: 25 },
        { playerId: 'D', amount: 25 },
        { playerId: 'A', amount: 20 },
      ],
    })
    expect(stackOf(result.state, 'C')).toBe(1005)
    expect(stackOf(result.state, 'D')).toBe(1005)
    expect(stackOf(result.state, 'A')).toBe(1000)
  })
})
