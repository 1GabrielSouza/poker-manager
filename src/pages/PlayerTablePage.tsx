import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { useSession } from '@/features/auth/session'
import { ActionFeedbackLine } from '@/features/table/components/ActionFeedbackLine'
import { ActionPad } from '@/features/table/components/ActionPad'
import { RankingList } from '@/features/table/components/RankingList'
import { SeatList } from '@/features/table/components/SeatList'
import { TableSummary } from '@/features/table/components/TableSummary'
import { buildPlayerView, buildRanking, buildTableView } from '@/features/table/view-model'
import { fetchMyPlayerId } from '@/features/tournaments/api'
import { describeError } from '@/features/tournaments/errors'
import { useSubmitAction } from '@/features/tournaments/use-submit-action'
import { useTournament } from '@/features/tournaments/use-tournament'
import { formatChips } from '@/lib/chips'

function PlayerTable({ tournamentId, userId }: { tournamentId: string; userId: string }) {
  const tournament = useTournament(tournamentId)
  // Revalida o vínculo: se o organizador liberar o lugar, este aparelho perde o acesso.
  const binding = useQuery({
    queryKey: ['my-binding', tournamentId, userId],
    queryFn: () => fetchMyPlayerId(tournamentId, userId),
    refetchInterval: 10_000,
  })
  const action = useSubmitAction({ tournamentId, version: tournament.data?.version })

  if (tournament.isPending || binding.isPending) return <p role="status">Carregando mesa…</p>
  if (tournament.isError) return <Notice tone="error">{describeError(tournament.error)}</Notice>
  if (binding.isError) return <Notice tone="error">{describeError(binding.error)}</Notice>
  const playerId = binding.data
  const record = tournament.data
  if (!playerId || !record) {
    return (
      <Notice tone="warning">
        Este aparelho não está vinculado a nenhum jogador desta mesa. Escaneie o QR Code do
        organizador para entrar.
      </Notice>
    )
  }

  const state = record.state
  const table = buildTableView(state)
  const me = buildPlayerView(state, playerId)
  const finished = state.status === 'awaiting-confirmation' || state.status === 'finished'

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-muted text-sm">{record.name}</p>
            <h1 className="text-2xl font-semibold">{me.me?.name}</h1>
          </div>
          <div className="text-right">
            <p className="text-muted text-sm">Seu stack</p>
            <p className="text-3xl font-semibold tabular-nums" data-testid="my-stack">
              {formatChips(me.me?.stack ?? 0)}
            </p>
          </div>
        </div>
        {me.me?.status === 'eliminated' && (
          <Notice tone="info" className="mt-3">
            Você foi eliminado
            {me.me.finishPosition ? ` em ${String(me.me.finishPosition)}º lugar` : ''}.
          </Notice>
        )}
      </Card>

      {state.status === 'paused' && (
        <Notice tone="warning">Torneio pausado pelo organizador.</Notice>
      )}
      {!tournament.live && (
        <p className="text-muted text-sm">Atualizando a cada 2 s (tempo real indisponível).</p>
      )}

      {me.isMyTurn && me.legal ? (
        <Card title="Sua vez">
          {me.toCall > 0 && (
            <p className="mb-3 text-lg">
              Para pagar: <strong className="tabular-nums">{formatChips(me.toCall)}</strong>
            </p>
          )}
          <ActionPad
            legal={me.legal}
            chipUnit={state.config.chipUnit}
            pending={action.pending}
            onSubmit={action.submit}
          />
        </Card>
      ) : (
        !finished && (
          <p className="text-muted" aria-live="polite">
            {me.toCall > 0 ? `Para pagar quando for sua vez: ${formatChips(me.toCall)}. ` : ''}
            Aguarde a sua vez.
          </p>
        )
      )}
      <ActionFeedbackLine feedback={action.feedback} />

      {finished ? (
        <Card title="Classificação">
          <RankingList entries={buildRanking(state)} />
        </Card>
      ) : (
        <Card title="Mesa">
          <div className="flex flex-col gap-4">
            <TableSummary view={table} />
            <SeatList seats={table.seats} highlightPlayerId={playerId} />
          </div>
        </Card>
      )}
    </div>
  )
}

export function PlayerTablePage() {
  const { tournamentId = '' } = useParams()
  const { session, loading } = useSession()
  return (
    <PageShell title="Mesa">
      <AppHeader />
      {loading ? (
        <p role="status">Carregando…</p>
      ) : session ? (
        <PlayerTable tournamentId={tournamentId} userId={session.user.id} />
      ) : (
        <Notice tone="warning">Entre pelo QR Code mostrado pelo organizador.</Notice>
      )}
    </PageShell>
  )
}
