import { randomUUID } from 'node:crypto'

import type { PGlite } from '@electric-sql/pglite'

import type { TournamentState } from '../../src/features/poker-engine/index.ts'
import type { AuthUser, Backend, ClaimResult } from '../functions/_shared/backend.ts'
import { runAs } from './test-db.ts'

export interface PgBackendOptions {
  db: PGlite
  /** Token de sessão → usuário (o Auth real valida o JWT). */
  resolveUser: (jwt: string) => AuthUser | null
  now: () => Date
}
function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : undefined
}

/**
 * Backend equivalente ao de produção (supabase-backend.deno.ts), em SQL
 * executado como service_role. Usado nos testes das funções e no servidor
 * falso do Supabase dos testes e2e.
 */
export function createPgBackend(options: PgBackendOptions): Backend {
  const { db, resolveUser, now } = options
  const service = <T>(fn: () => Promise<T>): Promise<T> => runAs(db, 'service_role', null, fn)
  return {
    getUser: (jwt) => Promise.resolve(resolveUser(jwt)),

    loadTournament: (id) =>
      service(async () => {
        const r = await db.query<{
          id: string
          organizer_id: string
          version: number
          state: TournamentState
        }>('select id, organizer_id, version, state from public.tournaments where id = $1', [id])
        const row = r.rows[0]
        return row
          ? { id: row.id, organizerId: row.organizer_id, version: row.version, state: row.state }
          : null
      }),

    findPlayerBinding: (tournamentId, userId) =>
      service(async () => {
        const r = await db.query<{ player_id: string }>(
          'select player_id from public.player_devices where tournament_id = $1 and user_id = $2',
          [tournamentId, userId],
        )
        return r.rows[0]?.player_id ?? null
      }),

    getAdminDevice: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ device_id_hash: string; last_heartbeat_at: Date | null }>(
          'select device_id_hash, last_heartbeat_at from public.admin_devices where tournament_id = $1',
          [tournamentId],
        )
        const row = r.rows[0]
        return row
          ? { deviceIdHash: row.device_id_hash, lastHeartbeatAt: row.last_heartbeat_at }
          : null
      }),

    registerAdminDevice: (tournamentId, userId, deviceIdHash) =>
      service(async () => {
        const r = await db.query<{ status: 'authorized' | 'read_only' }>(
          'select public.register_admin_device($1, $2, $3) as status',
          [tournamentId, userId, deviceIdHash],
        )
        return r.rows[0]?.status ?? 'read_only'
      }),

    adminHeartbeat: (tournamentId, userId, deviceIdHash) =>
      service(async () => {
        const r = await db.query<{ status: 'ok' | 'read_only' | 'not_registered' }>(
          'select public.admin_heartbeat($1, $2, $3) as status',
          [tournamentId, userId, deviceIdHash],
        )
        return r.rows[0]?.status ?? 'not_registered'
      }),

    transferAdminDevice: (tournamentId, userId, deviceIdHash, reason) =>
      service(async () => {
        const r = await db.query<{ status: 'transferred' | 'already_authorized' }>(
          'select public.transfer_admin_device($1, $2, $3, $4) as status',
          [tournamentId, userId, deviceIdHash, reason],
        )
        return r.rows[0]?.status ?? 'already_authorized'
      }),

    rotateJoinToken: (tournamentId, userId, tokenHash) =>
      service(async () => {
        await db.query('select public.rotate_join_token($1, $2, $3)', [
          tournamentId,
          userId,
          tokenHash,
        ])
      }),

    releasePlayerDevice: (tournamentId, userId, playerId, reason) =>
      service(async () => {
        const r = await db.query<{ status: 'released' | 'not_claimed' }>(
          'select public.release_player_device($1, $2, $3, $4) as status',
          [tournamentId, userId, playerId, reason],
        )
        return r.rows[0]?.status ?? 'not_claimed'
      }),

    findAction: (actionId) =>
      service(async () => {
        const r = await db.query<{
          tournament_id: string
          sequence: number
          resulting_version: number
        }>(
          'select tournament_id, sequence::int, resulting_version from public.tournament_actions where id = $1',
          [actionId],
        )
        const row = r.rows[0]
        return row
          ? {
              tournamentId: row.tournament_id,
              sequence: row.sequence,
              resultingVersion: row.resulting_version,
            }
          : null
      }),

    commitAction: (input) =>
      service(async () => {
        const r = await db.query<{
          outcome: 'committed' | 'duplicate' | 'stale'
          committed_sequence: number
          committed_version: number
        }>(
          `select outcome, committed_sequence::int, committed_version
           from public.commit_tournament_action(
             $1, $2, $3, $4, $5::jsonb, $6::public.actor_role, $7, $8,
             $9::public.action_origin, $10::timestamptz, $11::jsonb, $12::jsonb, $13::jsonb)`,
          [
            input.actionId,
            input.tournamentId,
            input.expectedVersion,
            input.actionType,
            JSON.stringify(input.payload),
            input.actorRole,
            input.actorUserId,
            input.actorPlayerId,
            input.origin,
            input.clientCreatedAt,
            JSON.stringify(input.newState),
            JSON.stringify(input.events),
            input.adjustment ? JSON.stringify(input.adjustment) : null,
          ],
        )
        const row = r.rows[0]
        if (!row) throw new Error('commit sem retorno')
        return {
          outcome: row.outcome,
          sequence: row.committed_sequence,
          version: row.committed_version,
        }
      }),

    createTournament: (input) =>
      service(async () => {
        await db.query('select public.create_tournament($1, $2, $3::jsonb, $4::jsonb, $5)', [
          input.id,
          input.organizerId,
          JSON.stringify(input.state),
          JSON.stringify(input.levels),
          input.joinTokenHash,
        ])
      }),

    getJoinTokenHash: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ join_token_hash: string }>(
          'select join_token_hash from public.tournament_secrets where tournament_id = $1',
          [tournamentId],
        )
        return r.rows[0]?.join_token_hash ?? null
      }),

    listJoinablePlayers: (tournamentId) =>
      service(async () => {
        const r = await db.query<{ id: string; name: string; seatIndex: number; claimed: boolean }>(
          `select p.id, p.display_name as name, p.seat_index as "seatIndex",
                  (d.player_id is not null) as claimed
           from public.players p
           left join public.player_devices d on d.player_id = p.id
           where p.tournament_id = $1 order by p.seat_index`,
          [tournamentId],
        )
        return r.rows
      }),

    claimPlayer: (tournamentId, playerId, userId) =>
      service(async (): Promise<ClaimResult> => {
        const mine = await db.query<{ player_id: string }>(
          'select player_id from public.player_devices where tournament_id = $1 and user_id = $2',
          [tournamentId, userId],
        )
        const current = mine.rows[0]
        if (current) return current.player_id === playerId ? 'already-yours' : 'user-has-other'
        try {
          await db.query(
            'insert into public.player_devices (player_id, tournament_id, user_id) values ($1, $2, $3)',
            [playerId, tournamentId, userId],
          )
          return 'claimed'
        } catch (error) {
          if (errorCode(error) === '23505') return 'taken'
          throw error
        }
      }),

    randomUUID: () => randomUUID(),
    now,
  }
}
