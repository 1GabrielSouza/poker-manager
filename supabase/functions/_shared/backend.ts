/**
 * Porta de acesso a dados das Edge Functions. A implementação real usa o
 * cliente service_role (supabase-backend.deno.ts); os testes usam PGlite.
 */
import type { EngineEvent, TournamentState } from '../../../src/features/poker-engine/index.ts'

export interface AuthUser {
  id: string
  isAnonymous: boolean
}

export interface StoredTournament {
  id: string
  organizerId: string
  version: number
  state: TournamentState
}

export type AdjustmentKind =
  | 'void_hand'
  | 'undo_last_action'
  | 'blind_level_change'
  | 'offline_recovery'
  | 'player_device_release'
  | 'admin_device_transfer'

export interface AdjustmentInput {
  kind: AdjustmentKind
  reason: string
  referencesActionId: string | null
}

export interface CommitInput {
  actionId: string
  tournamentId: string
  expectedVersion: number
  actionType: string
  payload: Record<string, unknown>
  actorRole: 'organizer' | 'player'
  actorUserId: string
  actorPlayerId: string | null
  origin: 'online' | 'offline_sync'
  clientCreatedAt: string | null
  newState: TournamentState
  events: EngineEvent[]
  adjustment: AdjustmentInput | null
}

export interface CommitOutcome {
  outcome: 'committed' | 'duplicate' | 'stale'
  sequence: number
  version: number
}

export interface StoredAction {
  tournamentId: string
  sequence: number
  resultingVersion: number
}

export interface CreateTournamentInput {
  id: string
  organizerId: string
  state: TournamentState
  levels: { smallBlind: number; bigBlind: number; durationMinutes: number }[]
  joinTokenHash: string
}

export interface JoinablePlayer {
  id: string
  name: string
  seatIndex: number
  claimed: boolean
}

export interface AdminDeviceRecord {
  /** SHA-256 (hex) do ID do dispositivo; o ID em si nunca é armazenado. */
  deviceIdHash: string
  lastHeartbeatAt: Date | null
}

export type ClaimResult = 'claimed' | 'already-yours' | 'taken' | 'user-has-other'

export interface Backend {
  getUser(jwt: string): Promise<AuthUser | null>
  loadTournament(tournamentId: string): Promise<StoredTournament | null>
  findPlayerBinding(tournamentId: string, userId: string): Promise<string | null>
  /** `null` se nenhum dispositivo administrativo foi registrado. */
  getAdminDevice(tournamentId: string): Promise<AdminDeviceRecord | null>
  registerAdminDevice(
    tournamentId: string,
    userId: string,
    deviceIdHash: string,
  ): Promise<'authorized' | 'read_only'>
  adminHeartbeat(
    tournamentId: string,
    userId: string,
    deviceIdHash: string,
  ): Promise<'ok' | 'read_only' | 'not_registered'>
  transferAdminDevice(
    tournamentId: string,
    userId: string,
    deviceIdHash: string,
    reason: string,
  ): Promise<'transferred' | 'already_authorized'>
  rotateJoinToken(tournamentId: string, userId: string, tokenHash: string): Promise<void>
  releasePlayerDevice(
    tournamentId: string,
    userId: string,
    playerId: string,
    reason: string,
  ): Promise<'released' | 'not_claimed'>
  findAction(actionId: string): Promise<StoredAction | null>
  commitAction(input: CommitInput): Promise<CommitOutcome>
  createTournament(input: CreateTournamentInput): Promise<void>
  getJoinTokenHash(tournamentId: string): Promise<string | null>
  listJoinablePlayers(tournamentId: string): Promise<JoinablePlayer[]>
  claimPlayer(tournamentId: string, playerId: string, userId: string): Promise<ClaimResult>
  randomUUID(): string
  now(): Date
}
