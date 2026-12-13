/**
 * Visão da mesa derivada do estado do motor (funções puras, sem React).
 * As telas só exibem o que vem daqui; nenhuma regra de jogo é recalculada
 * na interface — ações legais vêm de getLegalActions do próprio motor.
 */
import {
  getLegalActions,
  getLivePots,
  type BlindLevel,
  type Chips,
  type HandPhase,
  type LegalActions,
  type PlayerId,
  type PlayerStatus,
  type SeatStatus,
  type Street,
  type TournamentState,
  type TournamentStatus,
} from '@/features/poker-engine'
import { formatChips } from '@/lib/chips'

export const STREET_LABELS: Record<Street, string> = {
  preflop: 'Pré-flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
}

export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  setup: 'Em preparação',
  running: 'Em andamento',
  paused: 'Pausado',
  'awaiting-confirmation': 'Aguardando confirmação do encerramento',
  finished: 'Encerrado',
}

export type SeatRole = 'button' | 'small-blind' | 'big-blind'

export interface SeatView {
  playerId: PlayerId
  name: string
  stack: Chips
  status: PlayerStatus
  /** Situação na mão atual; `null` fora de mão ou se eliminado. */
  handStatus: SeatStatus | null
  committedThisRound: Chips
  committedThisHand: Chips
  roles: SeatRole[]
  isActor: boolean
  finishPosition: number | null
}

export interface PotView {
  amount: Chips
  eligible: { playerId: PlayerId; name: string }[]
}

export interface TableView {
  status: TournamentStatus
  /** Mão em andamento ou a última concluída; `null` antes da primeira. */
  hand: { number: number; street: Street; phase: HandPhase } | null
  /** Blinds da mão em andamento (ou do nível atual, sem mão ativa). */
  blinds: BlindLevel
  /** Blinds do nível atual, quando diferentes dos da mão em andamento. */
  nextBlinds: BlindLevel | null
  levelIndex: number
  levelCount: number
  potTotal: Chips
  currentBet: Chips
  actor: { playerId: PlayerId; name: string } | null
  seats: SeatView[]
  pots: PotView[]
}

function sameBlinds(a: BlindLevel, b: BlindLevel): boolean {
  return a.smallBlind === b.smallBlind && a.bigBlind === b.bigBlind
}

export function buildTableView(state: TournamentState): TableView {
  const level = state.config.blindLevels[state.blindLevelIndex] ?? { smallBlind: 0, bigBlind: 0 }
  const hand = state.hand
  const activeHand = hand && hand.phase !== 'complete' ? hand : null
  const nameOf = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? '—'

  const seats: SeatView[] = state.players.map((player) => {
    const seat = activeHand?.seats.find((s) => s.playerId === player.id)
    const roles: SeatRole[] = []
    if (activeHand) {
      if (activeHand.buttonPlayerId === player.id) roles.push('button')
      if (activeHand.smallBlindPlayerId === player.id) roles.push('small-blind')
      if (activeHand.bigBlindPlayerId === player.id) roles.push('big-blind')
    }
    return {
      playerId: player.id,
      name: player.name,
      stack: player.stack,
      status: player.status,
      handStatus: seat?.status ?? null,
      committedThisRound: seat?.committedThisRound ?? 0,
      committedThisHand: seat?.committedThisHand ?? 0,
      roles,
      isActor: activeHand?.actorPlayerId === player.id,
      finishPosition: player.finishPosition,
    }
  })

  const pots = activeHand
    ? activeHand.phase === 'showdown'
      ? activeHand.pots
      : getLivePots(activeHand)
    : []

  return {
    status: state.status,
    hand: hand ? { number: hand.number, street: hand.street, phase: hand.phase } : null,
    blinds: activeHand ? activeHand.blinds : level,
    nextBlinds: activeHand && !sameBlinds(activeHand.blinds, level) ? level : null,
    levelIndex: state.blindLevelIndex,
    levelCount: state.config.blindLevels.length,
    potTotal: activeHand ? activeHand.seats.reduce((sum, s) => sum + s.committedThisHand, 0) : 0,
    currentBet: activeHand?.currentBet ?? 0,
    actor:
      activeHand?.actorPlayerId != null
        ? { playerId: activeHand.actorPlayerId, name: nameOf(activeHand.actorPlayerId) }
        : null,
    seats,
    pots: pots.map((pot) => ({
      amount: pot.amount,
      eligible: pot.eligiblePlayerIds.map((id) => ({ playerId: id, name: nameOf(id) })),
    })),
  }
}

export interface PlayerView {
  me: SeatView | null
  isMyTurn: boolean
  /** Fichas para pagar a aposta atual (informativo também fora da vez). */
  toCall: Chips
  legal: LegalActions | null
}

export function buildPlayerView(state: TournamentState, playerId: PlayerId): PlayerView {
  const table = buildTableView(state)
  const me = table.seats.find((s) => s.playerId === playerId) ?? null
  const legal = getLegalActions(state, playerId)
  const owed = me ? Math.max(0, table.currentBet - me.committedThisRound) : 0
  return {
    me,
    isMyTurn: legal !== null,
    toCall: me ? Math.min(owed, me.stack) : 0,
    legal,
  }
}

/**
 * Valida o valor "aumentar para" antes de enviar (o servidor revalida).
 * Retorna a mensagem de erro ou `null`.
 */
export function validateBetAmount(
  legal: Pick<LegalActions, 'minRaiseTo' | 'maxTo'>,
  amount: number,
  chipUnit: Chips,
): string | null {
  if (!Number.isSafeInteger(amount)) return 'Informe um número inteiro de fichas.'
  if (amount > legal.maxTo) return `O máximo é ${formatChips(legal.maxTo)} (all-in).`
  if (amount === legal.maxTo) return null
  if (amount < legal.minRaiseTo) return `O mínimo é ${formatChips(legal.minRaiseTo)}.`
  if (amount % chipUnit !== 0) return `O valor deve ser múltiplo de ${formatChips(chipUnit)}.`
  return null
}

export interface RankingEntry {
  playerId: PlayerId
  name: string
  position: number | null
  stack: Chips
}

/** Classificação: posições finais definidas primeiro; depois quem segue ativo por stack. */
export function buildRanking(state: TournamentState): RankingEntry[] {
  return state.players
    .map((p) => ({ playerId: p.id, name: p.name, position: p.finishPosition, stack: p.stack }))
    .sort((a, b) => {
      if (a.position !== null && b.position !== null) return a.position - b.position
      if (a.position !== null) return -1
      if (b.position !== null) return 1
      return b.stack - a.stack
    })
}
