import { describe, expect, it } from 'vitest'

import {
  act,
  apply,
  applyAll,
  setupTournament,
  startHand,
} from '@/features/poker-engine/__tests__/helpers'

import {
  buildPlayerView,
  buildRanking,
  buildTableView,
  STREET_LABELS,
  validateBetAmount,
} from './view-model'

// Mesa padrão dos testes do motor: A (botão), B (SB 10), C (BB 20), D. Stacks 1000.

describe('buildTableView', () => {
  it('antes da primeira mão: sem mão, blinds do nível atual', () => {
    const view = buildTableView(setupTournament())
    expect(view.hand).toBeNull()
    expect(view.blinds).toEqual({ smallBlind: 10, bigBlind: 20 })
    expect(view.potTotal).toBe(0)
    expect(view.seats.map((s) => s.name)).toEqual([
      'Jogador A',
      'Jogador B',
      'Jogador C',
      'Jogador D',
    ])
  })

  it('durante a mão: pote, aposta atual, jogador da vez e posições', () => {
    let state = startHand(setupTournament())
    state = apply(state, act.raise('D', 60))
    const view = buildTableView(state)
    expect(view.hand).toMatchObject({ number: 1, street: 'preflop', phase: 'betting' })
    expect(view.potTotal).toBe(90)
    expect(view.currentBet).toBe(60)
    expect(view.actor?.name).toBe('Jogador A')
    const byName = Object.fromEntries(view.seats.map((s) => [s.name, s]))
    expect(byName['Jogador A']?.roles).toEqual(['button'])
    expect(byName['Jogador B']?.roles).toEqual(['small-blind'])
    expect(byName['Jogador C']?.roles).toEqual(['big-blind'])
    expect(byName['Jogador D']).toMatchObject({ committedThisRound: 60, stack: 940 })
    expect(byName['Jogador A']?.isActor).toBe(true)
  })

  it('nível novo agendado aparece como próximo, sem mudar os blinds da mão', () => {
    let state = startHand(setupTournament())
    state = apply(state, { type: 'SET_BLIND_LEVEL', levelIndex: 1, by: { role: 'organizer' } })
    const view = buildTableView(state)
    expect(view.blinds).toEqual({ smallBlind: 10, bigBlind: 20 })
    expect(view.nextBlinds).toEqual({ smallBlind: 20, bigBlind: 40 })
  })

  it('mostra situação de fold e all-in', () => {
    let state = startHand(setupTournament())
    state = applyAll(state, [act.fold('D'), act.allIn('A')])
    const byName = Object.fromEntries(buildTableView(state).seats.map((s) => [s.name, s]))
    expect(byName['Jogador D']?.handStatus).toBe('folded')
    expect(byName['Jogador A']?.handStatus).toBe('all-in')
  })

  it('no showdown expõe os potes com nomes dos elegíveis', () => {
    let state = startHand(setupTournament({ stacks: { B: 100 } }))
    state = applyAll(state, [act.fold('D'), act.fold('A'), act.allIn('B'), act.call('C')])
    const view = buildTableView(state)
    expect(view.hand?.phase).toBe('showdown')
    expect(view.pots).toEqual([
      {
        amount: 200,
        eligible: [
          { playerId: 'B', name: 'Jogador B' },
          { playerId: 'C', name: 'Jogador C' },
        ],
      },
    ])
  })

  it('rótulos de rua em português', () => {
    expect(STREET_LABELS).toEqual({
      preflop: 'Pré-flop',
      flop: 'Flop',
      turn: 'Turn',
      river: 'River',
    })
  })
})

describe('buildPlayerView', () => {
  it('na vez do jogador: valor a pagar e ações legais', () => {
    const state = startHand(setupTournament())
    const view = buildPlayerView(state, 'D')
    expect(view.me?.name).toBe('Jogador D')
    expect(view.isMyTurn).toBe(true)
    expect(view.toCall).toBe(20)
    expect(view.legal?.canRaise).toBe(true)
  })

  it('fora da vez: sem ações, mas com valor a pagar informativo', () => {
    const state = startHand(setupTournament())
    const view = buildPlayerView(state, 'B')
    expect(view.isMyTurn).toBe(false)
    expect(view.legal).toBeNull()
    expect(view.toCall).toBe(10)
  })

  it('participante desconhecido', () => {
    expect(buildPlayerView(setupTournament(), 'Z').me).toBeNull()
  })
})

describe('validateBetAmount', () => {
  const legal = { minRaiseTo: 40, maxTo: 1000 }

  it.each([40, 995, 1000])('aceita %i (mínimo, múltiplo da unidade ou all-in)', (amount) => {
    expect(validateBetAmount(legal, amount, 5)).toBeNull()
  })

  it('fora da unidade só é aceito se for o all-in', () => {
    expect(validateBetAmount(legal, 999, 5)).toMatch(/múltiplo de 5/)
  })

  it('rejeita abaixo do mínimo, acima do stack e não inteiros', () => {
    expect(validateBetAmount(legal, 35, 5)).toMatch(/mínimo é 40/)
    expect(validateBetAmount(legal, 1005, 5)).toMatch(/máximo é 1.000/)
    expect(validateBetAmount(legal, 40.5, 5)).toMatch(/inteiro/)
    expect(validateBetAmount(legal, Number.NaN, 5)).toMatch(/inteiro/)
  })

  it('all-in curto (máximo abaixo do mínimo) é aceito', () => {
    expect(validateBetAmount({ minRaiseTo: 30, maxTo: 30 }, 30, 25)).toBeNull()
  })
})

describe('buildRanking', () => {
  it('ordena por posição final e marca o campeão', () => {
    let state = startHand(setupTournament({ players: ['A', 'B'], stacks: { A: 100 } }))
    state = applyAll(state, [act.allIn('A'), act.call('B'), act.award([['B']])])
    expect(buildRanking(state)).toEqual([
      { playerId: 'B', name: 'Jogador B', position: 1, stack: 1100 },
      { playerId: 'A', name: 'Jogador A', position: 2, stack: 0 },
    ])
  })
})
