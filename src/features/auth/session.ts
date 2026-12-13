import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

import { getSupabase } from '@/lib/supabase'

export interface SessionState {
  session: Session | null
  loading: boolean
}

/** Sessão atual do Supabase Auth, atualizada a cada login/logout. */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ session: null, loading: true })

  useEffect(() => {
    const auth = getSupabase().auth
    let active = true
    void auth.getSession().then(({ data }) => {
      if (active) setState({ session: data.session, loading: false })
    })
    const { data } = auth.onAuthStateChange((_event, session) => {
      setState({ session, loading: false })
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return state
}

export function isOrganizerSession(session: Session | null): session is Session {
  return session !== null && session.user.is_anonymous !== true
}

export async function signInOrganizer(email: string, password: string): Promise<string | null> {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password })
  if (!error) return null
  return error.message.toLowerCase().includes('invalid')
    ? 'E-mail ou senha incorretos.'
    : 'Não foi possível entrar. Tente novamente.'
}

/** Cria a conta do organizador. Retorna se ainda é preciso confirmar o e-mail. */
export async function signUpOrganizer(
  email: string,
  password: string,
): Promise<{ error: string | null; needsConfirmation: boolean }> {
  const { data, error } = await getSupabase().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/organizador` },
  })
  if (error) {
    return {
      error: 'Não foi possível criar a conta. Verifique os dados.',
      needsConfirmation: false,
    }
  }
  return { error: null, needsConfirmation: data.session === null }
}

export async function signOut(): Promise<void> {
  await getSupabase().auth.signOut()
}

/**
 * Jogadores entram com sessão anônima (5.8). Uma sessão existente (inclusive
 * a do organizador, que também pode jogar) é reaproveitada.
 */
export async function ensureSession(): Promise<Session> {
  const auth = getSupabase().auth
  const current = await auth.getSession()
  if (current.data.session) return current.data.session
  const { data, error } = await auth.signInAnonymously()
  if (error || !data.session) {
    throw new Error('Não foi possível iniciar a sessão. Verifique a conexão.')
  }
  return data.session
}
