import { describe, expect, it } from 'vitest'

import { applyAction } from '../index'
import {
  act,
  apply,
  applyAll,
  expectError,
  expectOk,
  handOf,
  ORG,
  playerOf,
  setupTournament,
  startHand,
} from './helpers'

function foldToBigBlind(state: ReturnType<typeof startHand>) {
  let current = state
  while (handOf(current).phase === 'betting') {
    const actor = handOf(current).actorPlayerId
    if (!actor) break
    current = apply(current, act.fold(actor))
  }
  return current
}

describe('rotação do botão', () => {
  it('o botão avança um jogador por mão e os blinds acompanham', () => {
    let state = startHand(setupTournament())
    expect(handOf(state).buttonPlayerId).toBe('A')

    state = startHand(foldToBigBlind(state))
    expect(handOf(state).buttonPlayerId).toBe('B')
    expect(handOf(state).smallBlindPlayerId).toBe('C')
    expect(handOf(state).bigBlindPlayerId).toBe('D')
    expect(handOf(state).actorPlayerId).toBe('A')

    state = startHand(foldToBigBlind(state))
    expect(handOf(state).buttonPlayerId).toBe('C')
    expect(handOf(state).bigBlindPlayerId).toBe('A')
  })

  it('respeita o botão inicial escolhido', () => {
    const state = startHand(setupTournament({ button: 'C' }))
    expect(handOf(state).buttonPlayerId).toBe('C')
    expect(handOf(state).smallBlindPlayerId).toBe('D')
    expect(handOf(state).bigBlindPlayerId).toBe('A')
  })

  it('pula jogadores eliminados', () => {
    // B (SB) perde tudo na primeira mão.
    let state = startHand(setupTournament({ stacks: { B: 100 } }))
    state = applyAll(state, [act.fold('D'), act.fold('A'), act.allIn('B'), act.call('C')])
    state = apply(state, act.award([['C']]))
    expect(playerOf(state, 'B').status).toBe('eliminated')

    state = startHand(state)
    expect(handOf(state).buttonPlayerId).toBe('C')
    expect(handOf(state).smallBlindPlayerId).toBe('D')
    expect(handOf(state).bigBlindPlayerId).toBe('A')
    expect(handOf(state).seats.map((s) => s.playerId)).toEqual(['A', 'C', 'D'])
  })

  it('na transição para heads-up, ninguém paga BB duas vezes seguidas', () => {
    // A (botão) é eliminado; C foi BB na mão 1.
    let state = startHand(setupTournament({ players: ['A', 'B', 'C'], stacks: { A: 100 } }))
    state = applyAll(state, [act.allIn('A'), act.call('B'), act.fold('C')])
    state = apply(state, act.award([['B']]))
    expect(playerOf(state, 'A').status).toBe('eliminated')

    state = startHand(state)
    const hand = handOf(state)
    expect(hand.bigBlindPlayerId).toBe('B')
    expect(hand.buttonPlayerId).toBe('C')
    expect(hand.smallBlindPlayerId).toBe('C')
    expect(hand.actorPlayerId).toBe('C')
  })
})

describe('blinds com stack curto', () => {
  it('BB sem fichas suficientes fica all-in e o valor a pagar continua o BB cheio', () => {
    let state = startHand(setupTournament({ stacks: { C: 15 } }))
    expect(handOf(state).currentBet).toBe(20)
    expect(playerOf(state, 'C').stack).toBe(0)
    state = applyAll(state, [act.call('D'), act.fold('A'), act.fold('B')])
    // D pagou 20; C só cobriu 15: D recebe 5 de volta.
    expect(handOf(state).phase).toBe('showdown')
    expect(handOf(state).pots).toEqual([{ amount: 40, eligiblePlayerIds: ['C', 'D'] }])
    expect(playerOf(state, 'D').stack).toBe(985)
  })

  it('heads-up com SB all-in no blind vai direto ao showdown', () => {
    let state = setupTournament({ players: ['A', 'B'], stacks: { A: 5 } })
    state = startHand(state)
    const hand = handOf(state)
    expect(hand.phase).toBe('showdown')
    expect(hand.pots).toEqual([{ amount: 10, eligiblePlayerIds: ['A', 'B'] }])
    expect(playerOf(state, 'B').stack).toBe(995)
  })
})

describe('eliminação e classificação', () => {
  it('jogador sem fichas ao fim da mão é eliminado com a posição final', () => {
    let state = startHand(setupTournament({ stacks: { B: 100 } }))
    state = applyAll(state, [act.fold('D'), act.fold('A'), act.allIn('B'), act.call('C')])
    const result = expectOk(applyAction(state, act.award([['C']])))
    expect(result.events).toContainEqual({
      type: 'PLAYER_ELIMINATED',
      playerId: 'B',
      finishPosition: 4,
      handNumber: 1,
    })
    expect(playerOf(result.state, 'B')).toMatchObject({
      status: 'eliminated',
      stack: 0,
      finishPosition: 4,
      eliminatedInHand: 1,
    })
  })

  it('não elimina quem ainda tem fichas', () => {
    let state = startHand(setupTournament({ stacks: { B: 100 } }))
    state = applyAll(state, [act.fold('D'), act.fold('A'), act.allIn('B'), act.call('C')])
    state = apply(state, act.award([['B']]))
    expect(playerOf(state, 'B').status).toBe('active')
    expect(playerOf(state, 'B').stack).toBe(200)
  })

  it('eliminados na mesma mão: quem começou a mão com mais fichas fica melhor colocado', () => {
    let state = startHand(setupTournament({ stacks: { B: 100, C: 200 } }))
    state = applyAll(state, [act.raise('D', 300), act.fold('A'), act.allIn('B'), act.allIn('C')])
    expect(handOf(state).pots).toEqual([
      { amount: 300, eligiblePlayerIds: ['B', 'C', 'D'] },
      { amount: 200, eligiblePlayerIds: ['C', 'D'] },
    ])
    state = apply(state, act.award([['D'], ['D']]))
    expect(playerOf(state, 'C').finishPosition).toBe(3)
    expect(playerOf(state, 'B').finishPosition).toBe(4)
  })

  it('stacks iniciais iguais empatam na posição', () => {
    let state = startHand(setupTournament({ stacks: { B: 200, C: 200 } }))
    state = applyAll(state, [act.raise('D', 300), act.fold('A'), act.allIn('B'), act.allIn('C')])
    state = apply(state, act.award([['D']]))
    expect(playerOf(state, 'B').finishPosition).toBe(3)
    expect(playerOf(state, 'C').finishPosition).toBe(3)
  })

  it('último jogador vence; o encerramento exige confirmação do organizador', () => {
    let state = startHand(setupTournament({ players: ['A', 'B'], stacks: { A: 100 } }))
    state = applyAll(state, [act.allIn('A'), act.call('B')])
    const result = expectOk(applyAction(state, act.award([['B']])))
    expect(result.events).toContainEqual({ type: 'TOURNAMENT_WINNER_DETERMINED', playerId: 'B' })
    state = result.state
    expect(state.status).toBe('awaiting-confirmation')
    expect(playerOf(state, 'A').finishPosition).toBe(2)
    expect(playerOf(state, 'B').finishPosition).toBe(1)
    expectError(applyAction(state, { type: 'START_HAND', by: ORG }), 'INVALID_STATE')

    state = apply(state, { type: 'CONFIRM_FINISH', by: ORG })
    expect(state.status).toBe('finished')
  })

  it('não confirma encerramento com torneio em andamento', () => {
    const state = setupTournament()
    expectError(applyAction(state, { type: 'CONFIRM_FINISH', by: ORG }), 'INVALID_STATE')
  })
})
