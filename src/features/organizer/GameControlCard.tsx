import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { getLegalActions, type TournamentState } from '@/features/poker-engine'
import { ActionPad } from '@/features/table/components/ActionPad'
import { ShowdownPanel } from '@/features/table/components/ShowdownPanel'
import type { ActionIntent, SubmitActionInput } from '@/features/tournaments/api'
import { formatChips } from '@/lib/chips'

interface GameControlCardProps {
  state: TournamentState
  canAct: boolean
  pending: boolean
  submit: (action: ActionIntent, adjustment?: SubmitActionInput['adjustment']) => void
}

/**
 * Controles do organizador durante o torneio: iniciar mão, agir pelo jogador
 * da vez (5.8), confirmar vencedores, pausar e mudar nível (auditado, 5.7).
 */
export function GameControlCard({ state, canAct, pending, submit }: GameControlCardProps) {
  const [levelTarget, setLevelTarget] = useState<number | null>(null)
  const hand = state.hand
  const paused = state.status === 'paused'
  const disabled = !canAct || pending
  const handOpen = hand !== null && hand.phase !== 'complete'
  const actorId = hand?.phase === 'betting' ? hand.actorPlayerId : null
  const actor = actorId ? state.players.find((p) => p.id === actorId) : undefined
  const legal = actorId && !paused ? getLegalActions(state, actorId) : null
  const levels = state.config.blindLevels
  const target = levelTarget !== null ? levels[levelTarget] : undefined

  return (
    <Card
      title="Controle da partida"
      actions={
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() => {
            submit({ type: paused ? 'RESUME' : 'PAUSE' })
          }}
        >
          {paused ? 'Retomar' : 'Pausar'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {paused && <p className="text-warning-text">Torneio pausado: ações bloqueadas.</p>}

        {!handOpen && !paused && (
          <Button
            size="lg"
            disabled={disabled}
            onClick={() => {
              submit({ type: 'START_HAND' })
            }}
          >
            Iniciar mão {(state.handsPlayed + 1).toString()}
          </Button>
        )}

        {legal && actor && (
          <div className="flex flex-col gap-2">
            <p>
              Registrar ação por <strong>{actor.name}</strong>{' '}
              <span className="text-muted text-sm">
                (fica marcada como registrada pelo organizador)
              </span>
            </p>
            <ActionPad
              legal={legal}
              chipUnit={state.config.chipUnit}
              pending={disabled}
              onSubmit={submit}
            />
          </div>
        )}

        {hand?.phase === 'showdown' && !paused && (
          <ShowdownPanel
            key={hand.number}
            pots={hand.pots.map((pot) => ({
              amount: pot.amount,
              eligible: pot.eligiblePlayerIds.map((id) => ({
                playerId: id,
                name: state.players.find((p) => p.id === id)?.name ?? id,
              })),
            }))}
            pending={disabled}
            onSubmit={(winners) => {
              submit({ type: 'AWARD_POTS', winners })
            }}
          />
        )}

        <div className="border-surface-600 flex flex-wrap items-center gap-2 border-t pt-4">
          <span className="text-muted mr-auto text-sm">
            Nível {state.blindLevelIndex + 1} de {levels.length}
          </span>
          <Button
            variant="secondary"
            disabled={disabled || state.blindLevelIndex === 0}
            onClick={() => {
              setLevelTarget(state.blindLevelIndex - 1)
            }}
          >
            Nível anterior
          </Button>
          <Button
            variant="secondary"
            disabled={disabled || state.blindLevelIndex >= levels.length - 1}
            onClick={() => {
              setLevelTarget(state.blindLevelIndex + 1)
            }}
          >
            Próximo nível
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={levelTarget !== null}
        title={`Mudar para o nível ${String((levelTarget ?? 0) + 1)}?`}
        description={
          target
            ? `Blinds ${formatChips(target.smallBlind)} / ${formatChips(target.bigBlind)} a partir da próxima mão.`
            : ''
        }
        confirmLabel="Mudar nível"
        requireReason
        pending={pending}
        onCancel={() => {
          setLevelTarget(null)
        }}
        onConfirm={(reason) => {
          if (levelTarget === null) return
          submit(
            { type: 'SET_BLIND_LEVEL', levelIndex: levelTarget },
            { kind: 'blind_level_change', reason },
          )
          setLevelTarget(null)
        }}
      />
    </Card>
  )
}
