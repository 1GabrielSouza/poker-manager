import type { Session } from '@supabase/supabase-js'
import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'

import { PageShell } from '@/components/shared/PageShell'

import { isOrganizerSession, useSession } from './session'

/** Telas do organizador exigem conta (não sessão anônima de jogador). */
export function RequireOrganizer({ children }: { children: (session: Session) => ReactNode }) {
  const { session, loading } = useSession()
  const location = useLocation()

  if (loading) {
    return (
      <PageShell title="Carregando">
        <p role="status" className="text-muted">
          Carregando…
        </p>
      </PageShell>
    )
  }
  if (!isOrganizerSession(session)) {
    const next = encodeURIComponent(location.pathname)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return <>{children(session)}</>
}
