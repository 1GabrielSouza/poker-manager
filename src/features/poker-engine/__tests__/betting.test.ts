import { describe, expect, it } from 'vitest'

import { applyAction, getLegalActions } from '../index'
import {
  act,
  apply,
  applyAll,
  expectError,
  expectOk,
  handOf,
  seatOf,
  setupTournament,
  stackOf,
  startHand,
} from './helpers'

// Mesa padrão: A (botão), B (SB 10), C (BB 20), D (UTG). Stacks 1000, unidade 5.

describe('blinds e ordem de ação', () => {
  it('posta blinds e dá a vez ao primeiro jogador após o BB', () => {
    const state = startHand(setupTournament())
    const hand = handOf(state)
    expect(hand.buttonPlayerId).toBe('A')
    expect(hand.smallBlindPlayerId).toBe('B')
    expect(hand.bigBlindPlayerId).toBe('C')
    expect(hand.street).toBe('preflop')
    expect(hand.currentBet).toBe(20)
    expect(hand.actorPlayerId).toBe('D')
    expect(stackOf(state, 'B')).toBe(990)
    expect(stackOf(state, 'C')).toBe(980)
    expect(seatOf(state, 'B').committedThisRound).toBe(10)
    expect(seatOf(state, 'C').committedThisRound).toBe(20)
  })

  it('rejeita ação fora da vez', () => {
    const state = startHand(setupTournament())
    expectError(applyAction(state, act.call('A')), 'NOT_YOUR_TURN')
    expectError(applyAction(state, act.check('C')), 'NOT_YOUR_TURN')
  })

  it('rejeita ação de jogador desconhecido', () => {
    const state = startHand(setupTournament())
    expectError(applyAction(state, act.call('Z')), 'NOT_YOUR_TURN')
  })

  it('pós-flop, o primeiro a agir é o primeiro ativo após o botão e foldados são pulados', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.fold('D'), act.call('A'), act.call('B'), act.check('C')])
    expect(handOf(state).street).toBe('flop')
    expect(handOf(state).actorPlayerId).toBe('B')
    state = applyAll(state, [act.check('B'), act.check('C')])
    expect(handOf(state).actorPlayerId).toBe('A')
  })

  it('BB tem a opção de agir quando todos apenas pagaram', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.call('A'), act.call('B')])
    expect(handOf(state).street).toBe('preflop')
    expect(handOf(state).actorPlayerId).toBe('C')
    const legal = getLegalActions(state, 'C')
    expect(legal?.canCheck).toBe(true)
    expect(legal?.canRaise).toBe(true)
    expect(legal?.minRaiseTo).toBe(40)
  })

  it('avança flop, turn e river e chega ao showdown', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.call('A'), act.call('B'), act.check('C')])
    for (const street of ['flop', 'turn', 'river'] as const) {
      expect(handOf(state).street).toBe(street)
      state = applyAll(state, [act.check('B'), act.check('C'), act.check('D'), act.check('A')])
    }
    const hand = handOf(state)
    expect(hand.phase).toBe('showdown')
    expect(hand.actorPlayerId).toBeNull()
    expect(hand.pots).toEqual([{ amount: 80, eligiblePlayerIds: ['A', 'B', 'C', 'D'] }])
  })

  it('rejeita ações de aposta fora da fase de apostas', () => {
    let state = startHand(setupTournament({ players: ['A', 'B'] }))
    state = applyAll(state, [act.call('A'), act.check('B')])
    for (let i = 0; i < 3; i++) {
      state = applyAll(state, [act.check('B'), act.check('A')])
    }
    expect(handOf(state).phase).toBe('showdown')
    expectError(applyAction(state, act.check('B')), 'INVALID_STATE')
  })
})

describe('heads-up', () => {
  it('botão posta SB, age primeiro no pré-flop e por último depois', () => {
    let state = startHand(setupTournament({ players: ['A', 'B'] }))
    const hand = handOf(state)
    expect(hand.buttonPlayerId).toBe('A')
    expect(hand.smallBlindPlayerId).toBe('A')
    expect(hand.bigBlindPlayerId).toBe('B')
    expect(hand.actorPlayerId).toBe('A')
    state = applyAll(state, [act.call('A'), act.check('B')])
    expect(handOf(state).street).toBe('flop')
    expect(handOf(state).actorPlayerId).toBe('B')
  })
})

describe('Check e Call', () => {
  it('não permite Check diante de aposta', () => {
    const state = startHand(setupTournament())
    expectError(applyAction(state, act.check('D')), 'ILLEGAL_ACTION')
  })

  it('não permite Call sem aposta a pagar', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.call('A'), act.call('B'), act.check('C')])
    expectError(applyAction(state, act.call('B')), 'ILLEGAL_ACTION')
  })

  it('calcula o Call considerando o que o jogador já contribuiu na rodada', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.raise('A', 60)])
    expect(getLegalActions(state, 'B')?.callAmount).toBe(50)
    state = apply(state, act.call('B'))
    expect(stackOf(state, 'B')).toBe(940)
    expect(getLegalActions(state, 'C')?.callAmount).toBe(40)
    state = apply(state, act.call('C'))
    expect(stackOf(state, 'C')).toBe(940)
    expect(getLegalActions(state, 'D')?.callAmount).toBe(40)
  })

  it('separa contribuição na rodada e contribuição total na mão', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.call('D'), act.call('A'), act.call('B'), act.check('C')])
    expect(seatOf(state, 'C').committedThisRound).toBe(0)
    expect(seatOf(state, 'C').committedThisHand).toBe(20)
    state = applyAll(state, [act.bet('B', 50), act.call('C')])
    expect(seatOf(state, 'C').committedThisRound).toBe(50)
    expect(seatOf(state, 'C').committedThisHand).toBe(70)
    expect(stackOf(state, 'C')).toBe(930)
  })
})

describe('Bet e Raise', () => {
  function flop() {
    const state = startHand(setupTournament())
    return applyAll(state, [act.call('D'), act.call('A'), act.call('B'), act.check('C')])
  }

  it('aposta mínima é o Big Blind', () => {
    const state = flop()
    expectError(applyAction(state, act.bet('B', 15)), 'BELOW_MINIMUM')
    expectOk(applyAction(state, act.bet('B', 20)))
  })

  it('respeita a unidade mínima de ficha', () => {
    const state = flop()
    expectError(applyAction(state, act.bet('B', 23)), 'INVALID_AMOUNT')
    expectError(applyAction(state, act.bet('B', 0)), 'INVALID_AMOUNT')
    expectError(applyAction(state, act.bet('B', 22.5)), 'INVALID_AMOUNT')
  })

  it('rejeita aposta maior que o stack', () => {
    const state = flop()
    expectError(applyAction(state, act.bet('B', 2000)), 'INSUFFICIENT_CHIPS')
  })

  it('Bet com aposta aberta e Raise sem aposta são ilegais', () => {
    let state = flop()
    expectError(applyAction(state, act.raise('B', 40)), 'ILLEGAL_ACTION')
    state = apply(state, act.bet('B', 50))
    expectError(applyAction(state, act.bet('C', 100)), 'ILLEGAL_ACTION')
  })

  it('raise mínimo é a maior aposta mais o último aumento completo', () => {
    let state = startHand(setupTournament())
    expect(getLegalActions(state, 'D')?.minRaiseTo).toBe(40)
    expectError(applyAction(state, act.raise('D', 35)), 'BELOW_MINIMUM')
    state = apply(state, act.raise('D', 60))
    expect(handOf(state).minRaiseIncrement).toBe(40)
    expect(getLegalActions(state, 'A')?.minRaiseTo).toBe(100)
    expectError(applyAction(state, act.raise('A', 90)), 'BELOW_MINIMUM')
    state = apply(state, act.raise('A', 100))
    expect(handOf(state).currentBet).toBe(100)
  })

  it('raise igual à aposta atual é inválido', () => {
    const state = startHand(setupTournament())
    expectError(applyAction(state, act.raise('D', 20)), 'BELOW_MINIMUM')
  })

  it('Bet ou Raise com o stack inteiro vira all-in, mesmo abaixo do mínimo', () => {
    let state = startHand(setupTournament({ stacks: { D: 30 } }))
    state = apply(state, act.raise('D', 30))
    expect(seatOf(state, 'D').status).toBe('all-in')
    expect(stackOf(state, 'D')).toBe(0)
  })
})

describe('All-in', () => {
  it('coloca todo o stack e o jogador deixa de receber a vez', () => {
    let state = startHand(setupTournament())
    state = apply(state, act.allIn('D'))
    expect(stackOf(state, 'D')).toBe(0)
    expect(seatOf(state, 'D').status).toBe('all-in')
    expect(handOf(state).currentBet).toBe(1000)
    const legalA = getLegalActions(state, 'A')
    expect(legalA?.canRaise).toBe(false)
    expect(legalA?.callAmount).toBe(1000)
  })

  it('all-in menor que o valor a pagar é um call parcial', () => {
    let state = startHand(setupTournament({ stacks: { A: 300 } }))
    state = applyAll(state, [act.raise('D', 500), act.allIn('A')])
    expect(seatOf(state, 'A').committedThisRound).toBe(300)
    expect(handOf(state).currentBet).toBe(500)
  })

  it('quando todos estão all-in, vai direto ao showdown', () => {
    let state = startHand(setupTournament())
    state = apply(state, act.allIn('D'))
    const result = expectOk(
      applyAction(applyAll(state, [act.call('A'), act.fold('B')]), act.fold('C')),
    )
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'BOARD_RUNOUT', streets: ['flop', 'turn', 'river'] }),
    )
    expect(handOf(result.state).phase).toBe('showdown')
  })
})

describe('raise incompleto', () => {
  it('all-in curto não reabre a ação para quem já agiu', () => {
    // A (botão), B (SB), C (BB, stack curto)
    let state = startHand(setupTournament({ players: ['A', 'B', 'C'], stacks: { C: 150 } }))
    state = applyAll(state, [act.call('A'), act.call('B'), act.check('C')])
    state = applyAll(state, [act.bet('B', 100), act.allIn('C')])
    expect(handOf(state).currentBet).toBe(130)
    expect(handOf(state).minRaiseIncrement).toBe(100)

    // A ainda não agiu nesta rodada: pode aumentar.
    const legalA = getLegalActions(state, 'A')
    expect(legalA?.canRaise).toBe(true)
    expect(legalA?.minRaiseTo).toBe(230)
    state = apply(state, act.call('A'))

    // B já agiu e enfrenta só 30 a mais (< 100): só paga ou desiste.
    const legalB = getLegalActions(state, 'B')
    expect(legalB?.canRaise).toBe(false)
    expect(legalB?.canCall).toBe(true)
    expectError(applyAction(state, act.raise('B', 300)), 'BETTING_NOT_REOPENED')
    expectError(applyAction(state, act.allIn('B')), 'BETTING_NOT_REOPENED')
    state = apply(state, act.call('B'))
    expect(handOf(state).street).toBe('turn')
  })

  it('all-ins curtos que somados formam um aumento completo reabrem a ação', () => {
    let state = startHand(setupTournament({ stacks: { C: 170, D: 240 } }))
    state = applyAll(state, [act.call('D'), act.call('A'), act.call('B'), act.check('C')])
    state = applyAll(state, [act.bet('B', 100), act.allIn('C'), act.allIn('D')])
    expect(handOf(state).currentBet).toBe(220)
    state = apply(state, act.call('A'))
    const legalB = getLegalActions(state, 'B')
    expect(legalB?.canRaise).toBe(true)
    expect(legalB?.minRaiseTo).toBe(320)
    expectOk(applyAction(state, act.raise('B', 320)))
  })
})

describe('aposta não paga e mão sem disputa', () => {
  it('devolve ao apostador o excedente que ninguém cobriu', () => {
    let state = startHand(setupTournament({ players: ['A', 'B', 'C'], stacks: { B: 300 } }))
    state = applyAll(state, [act.raise('A', 500), act.allIn('B')])
    const result = expectOk(applyAction(state, act.fold('C')))
    expect(result.events).toContainEqual({
      type: 'UNCALLED_BET_RETURNED',
      playerId: 'A',
      amount: 200,
    })
    state = result.state
    expect(stackOf(state, 'A')).toBe(700)
    expect(handOf(state).phase).toBe('showdown')
    expect(handOf(state).pots).toEqual([{ amount: 620, eligiblePlayerIds: ['A', 'B'] }])
  })

  it('quando todos desistem, o último jogador leva o pote sem showdown', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.fold('D'), act.fold('A'), act.fold('B')])
    const hand = handOf(state)
    expect(hand.phase).toBe('complete')
    expect(stackOf(state, 'C')).toBe(1010)
    expect(stackOf(state, 'B')).toBe(990)
  })
})
