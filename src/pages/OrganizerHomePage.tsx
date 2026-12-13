import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Link } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { RequireOrganizer } from '@/features/auth/RequireOrganizer'
import { signOut } from '@/features/auth/session'
import { TOURNAMENT_STATUS_LABELS } from '@/features/table/view-model'
import { listOrganizerTournaments } from '@/features/tournaments/api'
import { describeError } from '@/features/tournaments/errors'

function TournamentList({ userId }: { userId: string }) {
  const query = useQuery({
    queryKey: ['organizer-tournaments', userId],
    queryFn: () => listOrganizerTournaments(userId),
  })

  if (query.isPending) return <p role="status">Carregando torneios…</p>
  if (query.isError) return <Notice tone="error">{describeError(query.error)}</Notice>
  if (query.data.length === 0) {
    return <p className="text-muted">Você ainda não criou nenhum torneio.</p>
  }
  return (
    <ul className="flex flex-col gap-2">
      {query.data.map((t) => (
        <li key={t.id}>
          <Link
            to={`/organizador/torneios/${t.id}`}
            className="bg-surface-900 border-surface-600 hover:border-felt-700 flex min-h-14 items-center justify-between gap-3 rounded-lg border px-4 py-3"
          >
            <span className="font-medium">{t.name}</span>
            <span className="text-muted text-sm">{TOURNAMENT_STATUS_LABELS[t.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function OrganizerHomePage() {
  return (
    <RequireOrganizer>
      {(session) => (
        <PageShell title="Meus torneios">
          <AppHeader>
            <span className="text-muted hidden text-sm sm:inline">{session.user.email}</span>
            <Button variant="ghost" onClick={() => void signOut()}>
              Sair
            </Button>
          </AppHeader>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">Meus torneios</h1>
            <Link
              to="/organizador/novo"
              className="bg-action text-on-action hover:bg-action-hover inline-flex min-h-12 items-center gap-2 rounded-lg px-4 font-medium"
            >
              <Plus aria-hidden="true" className="size-5" />
              Novo torneio
            </Link>
          </div>
          <TournamentList userId={session.user.id} />
        </PageShell>
      )}
    </RequireOrganizer>
  )
}
