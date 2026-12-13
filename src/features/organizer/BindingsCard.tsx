import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Notice } from '@/components/ui/Notice'
import { createEntryTransport } from '@/features/entry/transport'
import type { TournamentState } from '@/features/poker-engine'
import { fetchClaimedPlayerIds } from '@/features/tournaments/api'
import { describeError } from '@/features/tournaments/errors'

interface BindingsCardProps {
  tournamentId: string
  state: TournamentState
  deviceId: string
  canAct: boolean
}

/** Quem já entrou pelo QR e a opção de "trocar dispositivo" (5.8). */
export function BindingsCard({ tournamentId, state, deviceId, canAct }: BindingsCardProps) {
  const queryClient = useQueryClient()
  const queryKey = ['bindings', tournamentId]
  const claimed = useQuery({
    queryKey,
    queryFn: () => fetchClaimedPlayerIds(tournamentId),
    refetchInterval: 5_000,
  })
  const [releasing, setReleasing] = useState<{ id: string; name: string } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const release = async (reason: string) => {
    if (!releasing) return
    setPending(true)
    setError(null)
    try {
      await createEntryTransport(tournamentId, deviceId).releasePlayer(releasing.id, reason)
      setReleasing(null)
      await queryClient.invalidateQueries({ queryKey })
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card title="Aparelhos dos jogadores">
      {claimed.isError && <Notice tone="error">{describeError(claimed.error)}</Notice>}
      <ul className="flex flex-col gap-2">
        {state.players
          .filter((p) => p.status === 'active')
          .map((player) => {
            const isClaimed = claimed.data?.has(player.id) ?? false
            return (
              <li
                key={player.id}
                className="bg-surface-950 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2"
              >
                <span>
                  {player.name}{' '}
                  <span className={`text-sm ${isClaimed ? 'text-felt-400' : 'text-muted'}`}>
                    {isClaimed ? 'conectado' : 'aguardando entrada'}
                  </span>
                </span>
                {isClaimed && (
                  <Button
                    variant="secondary"
                    disabled={!canAct}
                    onClick={() => {
                      setError(null)
                      setReleasing({ id: player.id, name: player.name })
                    }}
                  >
                    Trocar dispositivo
                  </Button>
                )}
              </li>
            )
          })}
      </ul>
      <ConfirmDialog
        open={releasing !== null}
        title={`Liberar o lugar de ${releasing?.name ?? ''}?`}
        description="O aparelho atual deste jogador perde o acesso na hora. Ele poderá entrar de novo pelo QR em outro aparelho."
        confirmLabel="Liberar lugar"
        requireReason
        danger
        pending={pending}
        error={error}
        onCancel={() => {
          setReleasing(null)
        }}
        onConfirm={(reason) => void release(reason)}
      />
    </Card>
  )
}
