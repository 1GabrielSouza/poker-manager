import { useId, useState } from 'react'

import { Button } from '@/components/ui/Button'
import type { LegalActions } from '@/features/poker-engine'
import type { ActionIntent } from '@/features/tournaments/api'
import { formatChips } from '@/lib/chips'

import { validateBetAmount } from '../view-model'

interface ActionPadProps {
  legal: LegalActions
  chipUnit: number
  pending: boolean
  onSubmit: (intent: ActionIntent) => void
}

/**
 * Botões de ação do jogador da vez (Check, Call, Bet, Raise, Fold, All-in).
 * Só oferece o que o motor diz ser legal; o servidor revalida tudo.
 */
export function ActionPad({ legal, chipUnit, pending, onSubmit }: ActionPadProps) {
  const playerId = legal.playerId
  const canSize = legal.canBet || legal.canRaise
  // O valor digitado vale só para a situação atual da mesa; se o mínimo ou o
  // máximo mudarem (nova ação na mesa), volta ao mínimo.
  const situation = `${String(legal.minRaiseTo)}:${String(legal.maxTo)}`
  const [draft, setDraft] = useState({ situation, value: String(legal.minRaiseTo) })
  const amount = draft.situation === situation ? draft.value : String(legal.minRaiseTo)
  const setAmount = (value: string) => {
    setDraft({ situation, value })
  }
  const amountId = useId()
  const errorId = useId()

  const numeric = Number(amount)
  const amountError = canSize ? validateBetAmount(legal, numeric, chipUnit) : null

  const submitSized = () => {
    if (amountError) return
    onSubmit(
      legal.canBet
        ? { type: 'BET', playerId, amount: numeric }
        : { type: 'RAISE', playerId, to: numeric },
    )
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="lg"
          variant="danger"
          disabled={pending}
          onClick={() => {
            onSubmit({ type: 'FOLD', playerId })
          }}
        >
          Fold
        </Button>
        {legal.canCheck ? (
          <Button
            size="lg"
            disabled={pending}
            onClick={() => {
              onSubmit({ type: 'CHECK', playerId })
            }}
          >
            Check
          </Button>
        ) : (
          <Button
            size="lg"
            disabled={pending || !legal.canCall}
            onClick={() => {
              onSubmit({ type: 'CALL', playerId })
            }}
          >
            Call {formatChips(legal.callAmount)}
          </Button>
        )}
      </div>

      {canSize && (
        <div className="flex flex-col gap-2">
          <label htmlFor={amountId} className="text-sm font-medium">
            {legal.canBet ? 'Apostar' : 'Aumentar para'} (mín. {formatChips(legal.minRaiseTo)}, máx.{' '}
            {formatChips(legal.maxTo)})
          </label>
          <div className="flex gap-2">
            <input
              id={amountId}
              type="number"
              inputMode="numeric"
              min={legal.minRaiseTo}
              max={legal.maxTo}
              step={chipUnit}
              value={amount}
              aria-invalid={amountError ? true : undefined}
              aria-describedby={amountError ? errorId : undefined}
              onChange={(e) => {
                setAmount(e.target.value)
              }}
              className="border-surface-600 bg-surface-950 min-h-14 w-full min-w-0 rounded-lg border px-3 text-lg tabular-nums"
            />
            <Button size="lg" disabled={pending || amountError !== null} onClick={submitSized}>
              {legal.canBet ? 'Bet' : 'Raise'}
            </Button>
          </div>
          {amountError && (
            <p id={errorId} className="text-danger-text text-sm">
              {amountError}
            </p>
          )}
        </div>
      )}

      {legal.canAllIn && (
        <Button
          size="lg"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            onSubmit({ type: 'ALL_IN', playerId })
          }}
        >
          All-in ({formatChips(legal.maxTo)})
        </Button>
      )}
    </div>
  )
}
