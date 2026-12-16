/**
 * Ponto de entrada do motor: `applyAction(state, action)` é uma função pura.
 * Nunca altera o estado recebido; devolve o novo estado e os eventos gerados,
 * ou um erro tipado. Sem dependências de React, Supabase ou relógio.
 */
import { applyBettingAction } from './betting.ts'
import { engineError, isChipAmount } from './errors.ts'
import { awardPots, startHand, type Context } from './hand.ts'
import {
  MAX_CHIP_AMOUNT,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type AdminAction,
  type BettingAction,
  type CreateTournamentResult,
  type EngineAction,
  type EngineError,
  type EngineResult,
  type TournamentConfig,
  type TournamentState,
} from './types.ts'

const BETTING_TYPES: ReadonlySet<EngineAction['type']> = new Set([
  'CHECK',
  'CALL',
  'FOLD',
  'ALL_IN',
  'BET',
  'RAISE',
])

function isBettingAction(action: EngineAction): action is BettingAction {
  return BETTING_TYPES.has(action.type)
}

// ---------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------

function validateConfig(config: TournamentConfig): EngineError | null {
  const invalid = (message: string) => engineError('INVALID_CONFIG', message)
  const positive = (value: number) => isChipAmount(value) && value > 0 && value <= MAX_CHIP_AMOUNT
  const unit = config.chipUnit

  if (config.name.trim() === '') {
    return invalid('Informe o nome do torneio.')
  }
  if (!positive(unit)) {
    return invalid(`A unidade mínima de ficha deve ser um inteiro entre 1 e ${MAX_CHIP_AMOUNT}.`)
  }
  if (!positive(config.startingStack) || config.startingStack % unit !== 0) {
    return invalid(
      `O stack inicial deve ser um inteiro múltiplo de ${unit}, até ${MAX_CHIP_AMOUNT}.`,
    )
  }
  if (config.blindLevels.length === 0) {
    return invalid('Defina ao menos um nível de blinds.')
  }
  for (const [index, level] of config.blindLevels.entries()) {
    const label = `Nível ${String(index + 1)}`
    if (!positive(level.smallBlind) || !positive(level.bigBlind)) {
      return invalid(`${label}: blinds devem ser inteiros positivos até ${MAX_CHIP_AMOUNT}.`)
    }
    if (level.smallBlind % unit !== 0 || level.bigBlind % unit !== 0) {
      return invalid(`${label}: blinds devem ser múltiplos de ${unit}.`)
    }
    if (level.smallBlind > level.bigBlind) {
      return invalid(`${label}: o Small Blind não pode ser maior que o Big Blind.`)
    }
  }
  return null
}

export function createTournament(config: TournamentConfig): CreateTournamentResult {
  const error = validateConfig(config)
  if (error) {
    return { ok: false, error }
  }
  return {
    ok: true,
    state: {
      version: 0,
      config: structuredClone({ ...config, name: config.name.trim() }),
      status: 'setup',
      players: [],
      blindLevelIndex: 0,
      hand: null,
      handsPlayed: 0,
      buttonPlayerId: null,
      lastBigBlindPlayerId: null,
    },
  }
}

// ---------------------------------------------------------------------------
// Aplicação de ações
// ---------------------------------------------------------------------------

function authorize(action: EngineAction): EngineError | null {
  if (action.by.role === 'organizer') {
    return null
  }
  if (isBettingAction(action) && action.by.playerId === action.playerId) {
    return null
  }
  return engineError('FORBIDDEN', 'Ação permitida apenas ao organizador ou ao próprio jogador.')
}

export function applyAction(state: TournamentState, action: EngineAction): EngineResult {
  if (action.expectedVersion !== undefined && action.expectedVersion !== state.version) {
    return {
      ok: false,
      error: engineError(
        'STALE_STATE',
        `A mesa foi atualizada (versão ${state.version}); confira o estado antes de agir.`,
      ),
    }
  }
  const forbidden = authorize(action)
  if (forbidden) {
    return { ok: false, error: forbidden }
  }

  const ctx: Context = { state: structuredClone(state), events: [] }
  const error = isBettingAction(action)
    ? applyBettingAction(ctx, action, action.by.role === 'organizer')
    : applyAdminAction(ctx, action)
  if (error) {
    return { ok: false, error }
  }

  ctx.state.version += 1
  return { ok: true, state: ctx.state, events: ctx.events }
}

function applyAdminAction(ctx: Context, action: AdminAction): EngineError | null {
  const { state } = ctx
  const invalidState = (message: string) => engineError('INVALID_STATE', message)

  switch (action.type) {
    case 'ADD_PLAYER': {
      if (state.status !== 'setup') {
        return invalidState('Jogadores só podem ser adicionados antes do início.')
      }
      const id = action.playerId.trim()
      const name = action.name.trim()
      if (id === '' || name === '') {
        return engineError('INVALID_INPUT', 'Informe identificador e nome do jogador.')
      }
      if (state.players.some((p) => p.id === id)) {
        return engineError('DUPLICATE_PLAYER', 'Jogador já cadastrado.')
      }
      if (state.players.length >= MAX_PLAYERS) {
        return engineError('TABLE_FULL', `A mesa comporta no máximo ${MAX_PLAYERS} jogadores.`)
      }
      state.players.push({
        id,
        name,
        stack: state.config.startingStack,
        status: 'active',
        finishPosition: null,
        eliminatedInHand: null,
      })
      ctx.events.push({ type: 'PLAYER_ADDED', playerId: id, name })
      return null
    }

    case 'REMOVE_PLAYER': {
      if (state.status !== 'setup') {
        return invalidState('Jogadores só podem ser removidos antes do início.')
      }
      const index = state.players.findIndex((p) => p.id === action.playerId)
      if (index < 0) {
        return engineError('UNKNOWN_PLAYER', 'Jogador não encontrado.')
      }
      state.players.splice(index, 1)
      ctx.events.push({ type: 'PLAYER_REMOVED', playerId: action.playerId })
      return null
    }

    case 'START_TOURNAMENT': {
      if (state.status !== 'setup') {
        return invalidState('O torneio já foi iniciado.')
      }
      if (state.players.length < MIN_PLAYERS) {
        return engineError(
          'NOT_ENOUGH_PLAYERS',
          `São necessários ao menos ${MIN_PLAYERS} jogadores.`,
        )
      }
      if (!state.players.some((p) => p.id === action.buttonPlayerId)) {
        return engineError('UNKNOWN_PLAYER', 'Jogador do botão inicial não encontrado.')
      }
      for (const player of state.players) {
        player.stack = state.config.startingStack
      }
      state.status = 'running'
      state.buttonPlayerId = action.buttonPlayerId
      ctx.events.push({
        type: 'TOURNAMENT_STARTED',
        buttonPlayerId: action.buttonPlayerId,
        startingStack: state.config.startingStack,
      })
      return null
    }

    case 'PAUSE':
      if (state.status !== 'running') {
        return invalidState('Só é possível pausar um torneio em andamento.')
      }
      state.status = 'paused'
      ctx.events.push({ type: 'TOURNAMENT_PAUSED' })
      return null

    case 'RESUME':
      if (state.status !== 'paused') {
        return invalidState('O torneio não está pausado.')
      }
      state.status = 'running'
      ctx.events.push({ type: 'TOURNAMENT_RESUMED' })
      return null

    case 'SET_BLIND_LEVEL': {
      if (state.status !== 'running' && state.status !== 'paused') {
        return invalidState('Os blinds só podem mudar com o torneio em andamento.')
      }
      const index = action.levelIndex
      if (!Number.isInteger(index) || index < 0 || index >= state.config.blindLevels.length) {
        return engineError('INVALID_INPUT', 'Nível de blinds inexistente.')
      }
      state.blindLevelIndex = index
      // Vale a partir da próxima mão; a mão em andamento mantém seus blinds (5.7).
      ctx.events.push({
        type: 'BLIND_LEVEL_CHANGED',
        levelIndex: index,
        effectiveFromHand: state.handsPlayed + 1,
      })
      return null
    }

    case 'START_HAND': {
      if (state.status !== 'running') {
        return invalidState(
          state.status === 'paused'
            ? 'O torneio está pausado.'
            : 'O torneio não está em andamento.',
        )
      }
      if (state.hand && state.hand.phase !== 'complete') {
        return invalidState('Há uma mão em andamento.')
      }
      if (state.players.filter((p) => p.status === 'active').length < MIN_PLAYERS) {
        return engineError('NOT_ENOUGH_PLAYERS', 'Jogadores ativos insuficientes.')
      }
      startHand(ctx)
      return null
    }

    case 'AWARD_POTS':
      if (state.status !== 'running') {
        return invalidState('O torneio não está em andamento.')
      }
      if (state.hand?.phase !== 'showdown') {
        return invalidState('Não há showdown aguardando definição de vencedores.')
      }
      return awardPots(ctx, action.winners)

    case 'CONFIRM_FINISH':
      if (state.status !== 'awaiting-confirmation') {
        return invalidState('Ainda não há um vencedor definido.')
      }
      state.status = 'finished'
      ctx.events.push({ type: 'TOURNAMENT_FINISHED' })
      return null
  }
}
