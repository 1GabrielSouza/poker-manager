import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { formatChips } from '@/lib/chips'

import type { PotView } from '../view-model'

interface ShowdownPanelProps {
  pots: PotView[]
  pending: boolean
  onSubmit: (winners: string[][]) => void
}

/**
 * Showdown (5.5): para cada pote o organizador marca um ou mais vencedores
 * entre os elegíveis. Vários vencedores = pote dividido.
 */
export function ShowdownPanel({ pots, pending, onSubmit }: ShowdownPanelProps) {
  const [selected, setSelected] = useState<string[][]>(() =>
    pots.map((pot) =>
      pot.eligible.length === 1 && pot.eligible[0] ? [pot.eligible[0].playerId] : [],
    ),
  )
  const complete = pots.length > 0 && selected.every((winners) => winners.length > 0)

  const toggle = (potIndex: number, playerId: string) => {
    setSelected((current) =>
      current.map((winners, index) =>
        index !== potIndex
          ? winners
          : winners.includes(playerId)
            ? winners.filter((id) => id !== playerId)
            : [...winners, playerId],
      ),
    )
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (complete && !pending) onSubmit(selected)
      }}
    >
      {pots.map((pot, potIndex) => (
        <fieldset key={potIndex} className="border-surface-600 rounded-lg border p-3">
          <legend className="px-1 font-semibold">
            {potIndex === 0 ? 'Pote principal' : `Side pot ${String(potIndex)}`} ·{' '}
            {formatChips(pot.amount)}
          </legend>
          <div className="flex flex-col gap-1">
            {pot.eligible.map((player) => (
              <label key={player.playerId} className="flex min-h-12 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={selected[potIndex]?.includes(player.playerId) ?? false}
                  onChange={() => {
                    toggle(potIndex, player.playerId)
                  }}
                />
                {player.name}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <Button type="submit" size="lg" disabled={!complete || pending}>
        {pending ? 'Enviando…' : 'Confirmar vencedores'}
      </Button>
    </form>
  )
}
