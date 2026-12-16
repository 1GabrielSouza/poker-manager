// Implementação real do Backend para o runtime Deno das Edge Functions.
// A chave service_role vem do ambiente do Supabase (segredo do servidor) e
// nunca é enviada ao navegador.
import { createClient } from 'npm:@supabase/supabase-js@2'

import type { TournamentState } from '../../../src/features/poker-engine/index.ts'
import type { Backend, ClaimResult } from './backend.ts'

function requireEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`)
  return value
}

export function createSupabaseBackend(): Backend {
  const admin = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    async getUser(jwt) {
      const { data, error } = await admin.auth.getUser(jwt)
      if (error || !data.user) return null
      return { id: data.user.id, isAnonymous: data.user.is_anonymous ?? false }
    },

    async loadTournament(tournamentId) {
      const { data, error } = await admin
        .from('tournaments')
        .select('id, organizer_id, version, state')
        .eq('id', tournamentId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return {
        id: data.id as string,
        organizerId: data.organizer_id as string,
        version: data.version as number,
        state: data.state as TournamentState,
      }
    },

    async findPlayerBinding(tournamentId, userId) {
      const { data, error } = await admin
        .from('player_devices')
        .select('player_id')
        .eq('tournament_id', tournamentId)
        .eq('user_id', userId)
        .maybeSingle()
      if (error) throw error
      return (data?.player_id as string | undefined) ?? null
    },

    async getAdminDevice(tournamentId) {
      const { data, error } = await admin
        .from('admin_devices')
        .select('device_id_hash, last_heartbeat_at')
        .eq('tournament_id', tournamentId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      const last = data.last_heartbeat_at as string | null
      return {
        deviceIdHash: data.device_id_hash as string,
        lastHeartbeatAt: last ? new Date(last) : null,
      }
    },

    async registerAdminDevice(tournamentId, userId, deviceIdHash) {
      const { data, error } = await admin.rpc('register_admin_device', {
        p_tournament_id: tournamentId,
        p_user_id: userId,
        p_device_hash: deviceIdHash,
      })
      if (error) throw error
      return data as 'authorized' | 'read_only'
    },

    async adminHeartbeat(tournamentId, userId, deviceIdHash) {
      const { data, error } = await admin.rpc('admin_heartbeat', {
        p_tournament_id: tournamentId,
        p_user_id: userId,
        p_device_hash: deviceIdHash,
      })
      if (error) throw error
      return data as 'ok' | 'read_only' | 'not_registered'
    },

    async transferAdminDevice(tournamentId, userId, deviceIdHash, reason) {
      const { data, error } = await admin.rpc('transfer_admin_device', {
        p_tournament_id: tournamentId,
        p_user_id: userId,
        p_device_hash: deviceIdHash,
        p_reason: reason,
      })
      if (error) throw error
      return data as 'transferred' | 'already_authorized'
    },

    async rotateJoinToken(tournamentId, userId, tokenHash) {
      const { error } = await admin.rpc('rotate_join_token', {
        p_tournament_id: tournamentId,
        p_user_id: userId,
        p_token_hash: tokenHash,
      })
      if (error) throw error
    },

    async releasePlayerDevice(tournamentId, userId, playerId, reason) {
      const { data, error } = await admin.rpc('release_player_device', {
        p_tournament_id: tournamentId,
        p_user_id: userId,
        p_player_id: playerId,
        p_reason: reason,
      })
      if (error) throw error
      return data as 'released' | 'not_claimed'
    },

    async findAction(actionId) {
      const { data, error } = await admin
        .from('tournament_actions')
        .select('tournament_id, sequence, resulting_version')
        .eq('id', actionId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return {
        tournamentId: data.tournament_id as string,
        sequence: Number(data.sequence),
        resultingVersion: data.resulting_version as number,
      }
    },

    async commitAction(input) {
      const { data, error } = await admin.rpc('commit_tournament_action', {
        p_action_id: input.actionId,
        p_tournament_id: input.tournamentId,
        p_expected_version: input.expectedVersion,
        p_action_type: input.actionType,
        p_action_payload: input.payload,
        p_actor_role: input.actorRole,
        p_actor_user_id: input.actorUserId,
        p_actor_player_id: input.actorPlayerId,
        p_origin: input.origin,
        p_client_created_at: input.clientCreatedAt,
        p_new_state: input.newState,
        p_events: input.events,
        p_adjustment: input.adjustment,
      })
      if (error) throw error
      const row = (
        data as { outcome: string; committed_sequence: number; committed_version: number }[]
      )[0]
      if (!row) throw new Error('commit_tournament_action sem retorno')
      return {
        outcome: row.outcome as 'committed' | 'duplicate' | 'stale',
        sequence: Number(row.committed_sequence),
        version: row.committed_version,
      }
    },

    async createTournament(input) {
      const { error } = await admin.rpc('create_tournament', {
        p_tournament_id: input.id,
        p_organizer_id: input.organizerId,
        p_state: input.state,
        p_levels: input.levels,
        p_join_token_hash: input.joinTokenHash,
      })
      if (error) throw error
    },

    async getJoinTokenHash(tournamentId) {
      const { data, error } = await admin
        .from('tournament_secrets')
        .select('join_token_hash')
        .eq('tournament_id', tournamentId)
        .maybeSingle()
      if (error) throw error
      return (data?.join_token_hash as string | undefined) ?? null
    },

    async listJoinablePlayers(tournamentId) {
      const { data, error } = await admin
        .from('players')
        .select('id, display_name, seat_index, player_devices(player_id)')
        .eq('tournament_id', tournamentId)
        .order('seat_index')
      if (error) throw error
      return (data ?? []).map((row) => ({
        id: row.id as string,
        name: row.display_name as string,
        seatIndex: row.seat_index as number,
        claimed: Array.isArray(row.player_devices)
          ? row.player_devices.length > 0
          : row.player_devices !== null,
      }))
    },

    async claimPlayer(tournamentId, playerId, userId): Promise<ClaimResult> {
      const { data: mine, error: mineError } = await admin
        .from('player_devices')
        .select('player_id')
        .eq('tournament_id', tournamentId)
        .eq('user_id', userId)
        .maybeSingle()
      if (mineError) throw mineError
      if (mine) return mine.player_id === playerId ? 'already-yours' : 'user-has-other'

      const { error } = await admin
        .from('player_devices')
        .insert({ player_id: playerId, tournament_id: tournamentId, user_id: userId })
      if (error) {
        if (error.code === '23505') return 'taken'
        throw error
      }
      return 'claimed'
    },

    randomUUID: () => crypto.randomUUID(),
    now: () => new Date(),
  }
}
