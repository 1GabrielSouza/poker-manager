import { useQuery, useQueryClient } from '@tanstack/react-query'
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

import { getSupabase } from '@/lib/supabase'

import { fetchTournament } from './api'

/** Intervalo da consulta de reserva quando o Realtime não está conectado. */
export const FALLBACK_POLL_MS = 2_000

export function tournamentQueryKey(id: string) {
  return ['tournament', id] as const
}

/**
 * Estado do torneio sempre a partir do snapshot oficial do banco.
 * O Realtime só avisa que algo mudou; a cada aviso (e a cada reconexão)
 * buscamos o snapshot de novo — sem aplicar eventos parciais fora de ordem.
 * Sem Realtime, a consulta periódica mantém a mesa atualizada.
 */
export function useTournament(id: string) {
  const queryClient = useQueryClient()
  const [live, setLive] = useState(false)

  const query = useQuery({
    queryKey: tournamentQueryKey(id),
    queryFn: () => fetchTournament(id),
    refetchInterval: live ? false : FALLBACK_POLL_MS,
  })

  useEffect(() => {
    const supabase = getSupabase()
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: tournamentQueryKey(id) })
    }
    const channel = supabase
      .channel(`tournament:${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tournaments', filter: `id=eq.${id}` },
        refresh,
      )
      .subscribe((status) => {
        const connected = status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED
        setLive(connected)
        if (connected) refresh()
      })
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, queryClient])

  return { ...query, live }
}
