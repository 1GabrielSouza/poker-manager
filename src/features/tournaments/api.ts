/**
 * Acesso a dados do torneio. Leituras usam o cliente com a chave pública
 * (filtradas por RLS); toda escrita passa pelas Edge Functions, que validam
 * com o motor de poker no servidor (CLAUDE.md, seção 8).
 */
import type { TournamentState, TournamentStatus } from '@/features/poker-engine'
import { callFunction, getSupabase, type FunctionCallResult } from '@/lib/supabase'

export interface TournamentRecord {
  id: string
  organizerId: string
  name: string
  status: TournamentStatus
  version: number
  state: TournamentState
}

export interface TournamentSummary {
  id: string
  name: string
  status: TournamentStatus
  updatedAt: string
}

export class ApiError extends Error {
  readonly code: string
  readonly details: Record<string, unknown> | undefined

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.details = details
  }
}

function fail(result: FunctionCallResult): never {
  if (result.ok) throw new ApiError('UNEXPECTED_RESPONSE', 'Resposta inesperada do servidor.')
  throw new ApiError(result.code, result.message)
}

function field(data: unknown, key: string): unknown {
  return typeof data === 'object' && data !== null && key in data
    ? (data as Record<string, unknown>)[key]
    : undefined
}

export async function fetchTournament(id: string): Promise<TournamentRecord | null> {
  const { data, error } = await getSupabase()
    .from('tournaments')
    .select('id, organizer_id, name, status, version, state')
    .eq('id', id)
  if (error) throw new ApiError('READ_FAILED', 'Não foi possível carregar o torneio.')
  const row = (data as Record<string, unknown>[])[0]
  if (!row) return null
  return {
    id: row.id as string,
    organizerId: row.organizer_id as string,
    name: row.name as string,
    status: row.status as TournamentStatus,
    version: row.version as number,
    state: row.state as TournamentState,
  }
}

export async function listOrganizerTournaments(userId: string): Promise<TournamentSummary[]> {
  const { data, error } = await getSupabase()
    .from('tournaments')
    .select('id, name, status, updated_at')
    .eq('organizer_id', userId)
    .order('updated_at', { ascending: false })
  if (error) throw new ApiError('READ_FAILED', 'Não foi possível carregar seus torneios.')
  return (data as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    status: row.status as TournamentStatus,
    updatedAt: row.updated_at as string,
  }))
}

/** Participantes vinculados a um aparelho (o organizador vê todos; RLS). */
export async function fetchClaimedPlayerIds(tournamentId: string): Promise<Set<string>> {
  const { data, error } = await getSupabase()
    .from('player_devices')
    .select('player_id')
    .eq('tournament_id', tournamentId)
  if (error) throw new ApiError('READ_FAILED', 'Não foi possível carregar os vínculos.')
  return new Set((data as { player_id: string }[]).map((row) => row.player_id))
}

/** Participante vinculado a esta sessão, se houver (RLS: só o próprio vínculo). */
export async function fetchMyPlayerId(
  tournamentId: string,
  userId: string,
): Promise<string | null> {
  const { data, error } = await getSupabase()
    .from('player_devices')
    .select('player_id')
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)
  if (error) throw new ApiError('READ_FAILED', 'Não foi possível verificar seu lugar na mesa.')
  return (data as { player_id: string }[])[0]?.player_id ?? null
}

export interface CreateTournamentInput {
  name: string
  startingStack: number
  chipUnit: number
  levels: { smallBlind: number; bigBlind: number; durationMinutes: number }[]
}

export async function createTournament(
  input: CreateTournamentInput,
): Promise<{ tournamentId: string; joinToken: string }> {
  const result = await callFunction('create-tournament', { ...input })
  const tournamentId = result.ok ? field(result.data, 'tournamentId') : undefined
  const joinToken = result.ok ? field(result.data, 'joinToken') : undefined
  if (typeof tournamentId === 'string' && typeof joinToken === 'string') {
    return { tournamentId, joinToken }
  }
  return fail(result)
}

/** Ação sem autoria: o servidor deriva quem age a partir da sessão. */
export type ActionIntent = Record<string, unknown> & { type: string }

export interface SubmitActionInput {
  tournamentId: string
  expectedVersion: number
  action: ActionIntent
  /** Obrigatório para ações do organizador (dispositivo autorizado). */
  deviceId?: string
  adjustment?: { kind: string; reason: string }
}

/**
 * Envia a intenção de ação. Cada chamada leva um UUID novo (idempotency key)
 * e a versão conhecida do estado; o servidor rejeita se a mesa mudou.
 */
export async function submitAction(input: SubmitActionInput): Promise<{ version: number }> {
  const result = await callFunction('apply-action', {
    tournamentId: input.tournamentId,
    actionId: crypto.randomUUID(),
    expectedVersion: input.expectedVersion,
    action: input.action,
    ...(input.deviceId ? { deviceId: input.deviceId } : {}),
    ...(input.adjustment ? { adjustment: input.adjustment } : {}),
  })
  const version = result.ok ? field(result.data, 'version') : undefined
  if (typeof version === 'number') return { version }
  return fail(result)
}

export interface JoinablePlayer {
  id: string
  name: string
  claimed: boolean
}

export async function listJoinablePlayers(
  tournamentId: string,
  joinToken: string,
): Promise<JoinablePlayer[]> {
  const result = await callFunction('join-tournament', { tournamentId, joinToken })
  const players = result.ok ? field(result.data, 'players') : undefined
  if (Array.isArray(players)) return players as JoinablePlayer[]
  return fail(result)
}

export async function claimSeat(
  tournamentId: string,
  joinToken: string,
  playerId: string,
): Promise<void> {
  const result = await callFunction('join-tournament', { tournamentId, joinToken, playerId })
  if (!result.ok) fail(result)
}
