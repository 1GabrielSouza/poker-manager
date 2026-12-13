import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import type { TournamentState } from '@/features/poker-engine'
import { RankingList } from '@/features/table/components/RankingList'
import { buildRanking } from '@/features/table/view-model'
import type { ActionIntent } from '@/features/tournaments/api'

interface FinishCardProps {
  state: TournamentState
  canAct: boolean
  pending: boolean
  submit: (action: ActionIntent) => void
}

/** Classificação e confirmação do encerramento (5.6). */
export function FinishCard({ state, canAct, pending, submit }: FinishCardProps) {
  const [confirming, setConfirming] = useState(false)
  const awaiting = state.status === 'awaiting-confirmation'
  return (
    <Card title={awaiting ? 'Temos um campeão' : 'Classificação final'}>
      <RankingList entries={buildRanking(state)} />
      {awaiting && (
        <Button
          size="lg"
          className="mt-4 w-full"
          disabled={!canAct || pending}
          onClick={() => {
            setConfirming(true)
          }}
        >
          Confirmar encerramento
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        title="Encerrar o torneio?"
        description="A classificação será confirmada e o torneio não aceitará mais ações."
        confirmLabel="Encerrar"
        pending={pending}
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={() => {
          submit({ type: 'CONFIRM_FINISH' })
          setConfirming(false)
        }}
      />
    </Card>
  )
}
