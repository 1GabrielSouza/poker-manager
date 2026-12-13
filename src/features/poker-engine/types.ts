/**
 * Tipos do motor de poker (No-Limit Texas Hold'em, torneio de mesa única).
 *
 * Regras de negócio: CLAUDE.md, seção 5. Fichas são sempre inteiros
 * (`Chips`); o motor valida isso em todas as entradas.
 */

export type Chips = number
export type PlayerId = string

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 10
/**
 * Maior valor aceito para stack inicial e blinds (10^12). Garante que o total
 * de fichas da mesa (até MAX_PLAYERS × stack) continue um inteiro seguro.
 */
export const MAX_CHIP_AMOUNT = 1_000_000_000_000

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

export interface BlindLevel {
  smallBlind: Chips
  bigBlind: Chips
}

export interface TournamentConfig {
  name: string
  startingStack: Chips
  /** Menor ficha física; apostas e blinds são múltiplos dela (exceto all-in). */
  chipUnit: Chips
  blindLevels: BlindLevel[]
}

// ---------------------------------------------------------------------------
// Estados
// ---------------------------------------------------------------------------

/**
 * Transições válidas do torneio:
 * setup → running ⇄ paused
 * running → awaiting-confirmation (resta um jogador) → finished
 */
export type TournamentStatus = 'setup' | 'running' | 'paused' | 'awaiting-confirmation' | 'finished'

export type PlayerStatus = 'active' | 'eliminated'

export interface PlayerState {
  id: PlayerId
  name: string
  /** Fichas disponíveis (fora do pote). */
  stack: Chips
  status: PlayerStatus
  /** Posição final (1 = campeão). Empates compartilham a posição. */
  finishPosition: number | null
  eliminatedInHand: number | null
}

/** Rodadas de apostas, na ordem. */
export type Street = 'preflop' | 'flop' | 'turn' | 'river'
export const STREETS: readonly Street[] = ['preflop', 'flop', 'turn', 'river']

/**
 * Transições válidas da mão:
 * betting → showdown → complete
 * betting → complete (todos menos um desistiram)
 */
export type HandPhase = 'betting' | 'showdown' | 'complete'

/** Situação do jogador dentro da mão. */
export type SeatStatus = 'in' | 'folded' | 'all-in'

export interface HandSeat {
  playerId: PlayerId
  stackAtStart: Chips
  /** Contribuição na rodada de apostas atual. */
  committedThisRound: Chips
  /** Contribuição total na mão (inclui a rodada atual). */
  committedThisHand: Chips
  status: SeatStatus
  /** Já agiu voluntariamente nesta rodada (postar blind não conta). */
  hasActed: boolean
  /** Maior aposta da rodada no momento da última ação do jogador. */
  actedAtBet: Chips
}

export interface Pot {
  amount: Chips
  eligiblePlayerIds: PlayerId[]
}

export interface HandState {
  number: number
  phase: HandPhase
  street: Street
  /** Blinds congelados no início da mão. */
  blinds: BlindLevel
  buttonPlayerId: PlayerId
  smallBlindPlayerId: PlayerId
  bigBlindPlayerId: PlayerId
  /** Jogadores na mão, na ordem dos lugares. */
  seats: HandSeat[]
  /** Maior aposta da rodada (valor "para" pagar). */
  currentBet: Chips
  /** Tamanho do último aumento completo; define o raise mínimo. */
  minRaiseIncrement: Chips
  actorPlayerId: PlayerId | null
  /** Potes a distribuir; preenchido no showdown. */
  pots: Pot[]
}

export interface TournamentState {
  /** Incrementa a cada ação aceita; usado para detectar ações obsoletas. */
  version: number
  config: TournamentConfig
  status: TournamentStatus
  /** Jogadores na ordem dos lugares (sentido horário). */
  players: PlayerState[]
  blindLevelIndex: number
  hand: HandState | null
  handsPlayed: number
  /** Botão inicial (antes da 1ª mão) ou da última mão. */
  buttonPlayerId: PlayerId | null
  lastBigBlindPlayerId: PlayerId | null
}

// ---------------------------------------------------------------------------
// Ações (comandos)
// ---------------------------------------------------------------------------

export type Actor = { role: 'organizer' } | { role: 'player'; playerId: PlayerId }

interface ActionBase {
  by: Actor
  /** Se informada, a ação só é aceita se o estado estiver nesta versão. */
  expectedVersion?: number
}

export interface AddPlayerAction extends ActionBase {
  type: 'ADD_PLAYER'
  playerId: PlayerId
  name: string
}
export interface RemovePlayerAction extends ActionBase {
  type: 'REMOVE_PLAYER'
  playerId: PlayerId
}
export interface StartTournamentAction extends ActionBase {
  type: 'START_TOURNAMENT'
  buttonPlayerId: PlayerId
}
export interface PauseAction extends ActionBase {
  type: 'PAUSE'
}
export interface ResumeAction extends ActionBase {
  type: 'RESUME'
}
export interface SetBlindLevelAction extends ActionBase {
  type: 'SET_BLIND_LEVEL'
  levelIndex: number
}
export interface StartHandAction extends ActionBase {
  type: 'START_HAND'
}
export interface AwardPotsAction extends ActionBase {
  type: 'AWARD_POTS'
  /** Vencedores de cada pote, na mesma ordem de `hand.pots`. */
  winners: PlayerId[][]
}
export interface ConfirmFinishAction extends ActionBase {
  type: 'CONFIRM_FINISH'
}

export interface CheckAction extends ActionBase {
  type: 'CHECK'
  playerId: PlayerId
}
export interface CallAction extends ActionBase {
  type: 'CALL'
  playerId: PlayerId
}
export interface FoldAction extends ActionBase {
  type: 'FOLD'
  playerId: PlayerId
}
export interface AllInAction extends ActionBase {
  type: 'ALL_IN'
  playerId: PlayerId
}
export interface BetAction extends ActionBase {
  type: 'BET'
  playerId: PlayerId
  /** Total apostado na rodada. */
  amount: Chips
}
export interface RaiseAction extends ActionBase {
  type: 'RAISE'
  playerId: PlayerId
  /** "Aumentar para": total do jogador na rodada após o aumento. */
  to: Chips
}

export type BettingAction =
  CheckAction | CallAction | FoldAction | AllInAction | BetAction | RaiseAction

export type AdminAction =
  | AddPlayerAction
  | RemovePlayerAction
  | StartTournamentAction
  | PauseAction
  | ResumeAction
  | SetBlindLevelAction
  | StartHandAction
  | AwardPotsAction
  | ConfirmFinishAction

export type EngineAction = AdminAction | BettingAction

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

export type ActedAs = 'check' | 'call' | 'bet' | 'raise' | 'fold'

export interface PotShare {
  playerId: PlayerId
  amount: Chips
}

export type EngineEvent =
  | { type: 'PLAYER_ADDED'; playerId: PlayerId; name: string }
  | { type: 'PLAYER_REMOVED'; playerId: PlayerId }
  | { type: 'TOURNAMENT_STARTED'; buttonPlayerId: PlayerId; startingStack: Chips }
  | { type: 'TOURNAMENT_PAUSED' }
  | { type: 'TOURNAMENT_RESUMED' }
  | { type: 'BLIND_LEVEL_CHANGED'; levelIndex: number; effectiveFromHand: number }
  | {
      type: 'HAND_STARTED'
      handNumber: number
      buttonPlayerId: PlayerId
      smallBlindPlayerId: PlayerId
      bigBlindPlayerId: PlayerId
      blinds: BlindLevel
    }
  | {
      type: 'BLIND_POSTED'
      playerId: PlayerId
      blind: 'small' | 'big'
      amount: Chips
      allIn: boolean
    }
  | {
      type: 'PLAYER_ACTED'
      playerId: PlayerId
      action: ActedAs
      /** Fichas adicionadas ao pote por esta ação. */
      amount: Chips
      /** Total do jogador na rodada após a ação. */
      totalInRound: Chips
      allIn: boolean
      /** Raise/bet abaixo do aumento mínimo (all-in curto). */
      incomplete: boolean
      byOrganizer: boolean
    }
  | { type: 'UNCALLED_BET_RETURNED'; playerId: PlayerId; amount: Chips }
  | { type: 'BETTING_ROUND_COMPLETED'; street: Street }
  | { type: 'STREET_STARTED'; street: Street }
  | { type: 'BOARD_RUNOUT'; streets: Street[] }
  | { type: 'SHOWDOWN_STARTED'; pots: Pot[] }
  | { type: 'POT_AWARDED'; potIndex: number; amount: Chips; shares: PotShare[] }
  | { type: 'HAND_COMPLETED'; handNumber: number }
  | { type: 'PLAYER_ELIMINATED'; playerId: PlayerId; finishPosition: number; handNumber: number }
  | { type: 'TOURNAMENT_WINNER_DETERMINED'; playerId: PlayerId }
  | { type: 'TOURNAMENT_FINISHED' }

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

export type EngineErrorCode =
  | 'INVALID_CONFIG'
  | 'INVALID_INPUT'
  | 'INVALID_STATE'
  | 'STALE_STATE'
  | 'FORBIDDEN'
  | 'UNKNOWN_PLAYER'
  | 'DUPLICATE_PLAYER'
  | 'TABLE_FULL'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_YOUR_TURN'
  | 'ILLEGAL_ACTION'
  | 'INVALID_AMOUNT'
  | 'BELOW_MINIMUM'
  | 'INSUFFICIENT_CHIPS'
  | 'BETTING_NOT_REOPENED'
  | 'INVALID_WINNERS'

export interface EngineError {
  code: EngineErrorCode
  message: string
}

export interface EngineSuccess {
  ok: true
  state: TournamentState
  events: EngineEvent[]
}

export interface EngineFailure {
  ok: false
  error: EngineError
}

export type EngineResult = EngineSuccess | EngineFailure

export type CreateTournamentResult =
  { ok: true; state: TournamentState } | { ok: false; error: EngineError }

/** Opções disponíveis para o jogador da vez. */
export interface LegalActions {
  playerId: PlayerId
  canFold: boolean
  canCheck: boolean
  canCall: boolean
  /** Fichas que o Call adiciona (limitado ao stack). */
  callAmount: Chips
  canBet: boolean
  canRaise: boolean
  canAllIn: boolean
  /** Menor total válido para Bet/Raise (ou o all-in, se menor). */
  minRaiseTo: Chips
  /** Maior total possível na rodada (all-in). */
  maxTo: Chips
}
