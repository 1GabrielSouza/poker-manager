import { Link, useParams } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { useAdminDevice } from '@/features/admin-device/use-admin-device'
import { RequireOrganizer } from '@/features/auth/RequireOrganizer'
import { BindingsCard } from '@/features/organizer/BindingsCard'
import { DeviceBanner } from '@/features/organizer/DeviceBanner'
import { FinishCard } from '@/features/organizer/FinishCard'
import { GameControlCard } from '@/features/organizer/GameControlCard'
import { JoinQrCard } from '@/features/organizer/JoinQrCard'
import { PlayersSetupCard } from '@/features/organizer/PlayersSetupCard'
import { ActionFeedbackLine } from '@/features/table/components/ActionFeedbackLine'
import { SeatList } from '@/features/table/components/SeatList'
import { TableSummary } from '@/features/table/components/TableSummary'
import { buildTableView, TOURNAMENT_STATUS_LABELS } from '@/features/table/view-model'
import { describeError } from '@/features/tournaments/errors'
import { useSubmitAction } from '@/features/tournaments/use-submit-action'
import { useTournament } from '@/features/tournaments/use-tournament'

function Panel({ tournamentId }: { tournamentId: string }) {
  const tournament = useTournament(tournamentId)
  const device = useAdminDevice(tournamentId)
  const record = tournament.data ?? null
  const action = useSubmitAction({
    tournamentId,
    version: record?.version,
    deviceId: device.deviceId,
  })

  if (tournament.isPending) return <p role="status">Carregando torneio…</p>
  if (tournament.isError) return <Notice tone="error">{describeError(tournament.error)}</Notice>
  if (!record) {
    return <Notice tone="error">Torneio não encontrado ou sem permissão de acesso.</Notice>
  }

  const state = record.state
  const view = buildTableView(state)
  const canAct = device.canAct
  const setup = state.status === 'setup'
  const playing = state.status === 'running' || state.status === 'paused'
  const ended = state.status === 'awaiting-confirmation' || state.status === 'finished'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{record.name}</h1>
        <span className="text-muted text-sm">
          {TOURNAMENT_STATUS_LABELS[state.status]} ·{' '}
          {tournament.live ? 'tempo real' : 'atualizando a cada 2 s'}
        </span>
      </div>

      <DeviceBanner status={device.status} onTakeControl={device.takeControl} />
      <ActionFeedbackLine feedback={action.feedback} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-4">
          {setup && (
            <PlayersSetupCard
              state={state}
              canAct={canAct}
              pending={action.pending}
              submit={action.submit}
            />
          )}
          {(playing || ended) && (
            <Card title="Mesa">
              <div className="flex flex-col gap-4">
                <TableSummary view={view} />
                <SeatList seats={view.seats} />
              </div>
            </Card>
          )}
          {playing && (
            <GameControlCard
              state={state}
              canAct={canAct}
              pending={action.pending}
              submit={action.submit}
            />
          )}
          {ended && (
            <FinishCard
              state={state}
              canAct={canAct}
              pending={action.pending}
              submit={action.submit}
            />
          )}
        </div>
        <div className="flex flex-col gap-4">
          {state.status !== 'finished' && (
            <JoinQrCard tournamentId={tournamentId} deviceId={device.deviceId} canAct={canAct} />
          )}
          {!setup && state.status !== 'finished' && (
            <BindingsCard
              tournamentId={tournamentId}
              state={state}
              deviceId={device.deviceId}
              canAct={canAct}
            />
          )}
        </div>
      </div>
    </div>
  )
}

export function OrganizerPanelPage() {
  const { tournamentId = '' } = useParams()
  return (
    <RequireOrganizer>
      {() => (
        <PageShell title="Painel do torneio">
          <AppHeader>
            <Link
              to="/organizador"
              className="text-muted min-h-12 content-center px-2 hover:text-zinc-100"
            >
              Meus torneios
            </Link>
          </AppHeader>
          <Panel tournamentId={tournamentId} />
        </PageShell>
      )}
    </RequireOrganizer>
  )
}
