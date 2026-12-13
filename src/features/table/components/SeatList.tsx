import type { ReactNode } from 'react'

import { formatChips } from '@/lib/chips'

import type { SeatRole, SeatView } from '../view-model'

const ROLE_BADGES: Record<SeatRole, { short: string; label: string }> = {
  button: { short: 'D', label: 'Botão' },
  'small-blind': { short: 'SB', label: 'Small Blind' },
  'big-blind': { short: 'BB', label: 'Big Blind' },
}

function statusText(seat: SeatView): string | null {
  if (seat.status === 'eliminated') {
    return seat.finishPosition ? `Eliminado · ${String(seat.finishPosition)}º` : 'Eliminado'
  }
  if (seat.handStatus === 'folded') return 'Desistiu'
  if (seat.handStatus === 'all-in') return 'All-in'
  return null
}

interface SeatListProps {
  seats: SeatView[]
  /** Destaca o participante deste dispositivo. */
  highlightPlayerId?: string | null
  /** Conteúdo extra por linha (ex.: ações do organizador). */
  renderExtra?: (seat: SeatView) => ReactNode
}

export function SeatList({ seats, highlightPlayerId = null, renderExtra }: SeatListProps) {
  return (
    <ul className="flex flex-col gap-2" aria-label="Jogadores na mesa">
      {seats.map((seat) => {
        const status = statusText(seat)
        const muted = seat.status === 'eliminated' || seat.handStatus === 'folded'
        return (
          <li
            key={seat.playerId}
            aria-current={seat.isActor ? 'true' : undefined}
            className={`bg-surface-950 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 ${
              seat.isActor ? 'border-felt-400' : 'border-transparent'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className={`truncate font-medium ${muted ? 'text-muted' : ''}`}>
                {seat.name}
                {seat.playerId === highlightPlayerId && <span className="text-muted"> (você)</span>}
              </span>
              {seat.roles.map((role) => (
                <abbr
                  key={role}
                  title={ROLE_BADGES[role].label}
                  aria-label={ROLE_BADGES[role].label}
                  className="border-gold-500/60 text-gold-400 rounded border px-1.5 text-sm font-semibold no-underline"
                >
                  {ROLE_BADGES[role].short}
                </abbr>
              ))}
              {seat.isActor && <span className="text-felt-400 text-sm font-semibold">na vez</span>}
              {status && <span className="text-muted text-sm">{status}</span>}
            </div>
            <div className="flex items-baseline gap-3 tabular-nums">
              {seat.committedThisRound > 0 && (
                <span className="text-sm">
                  <span className="text-muted">aposta </span>
                  {formatChips(seat.committedThisRound)}
                </span>
              )}
              <span className="font-semibold" aria-label={`Stack de ${seat.name}`}>
                {formatChips(seat.stack)}
              </span>
            </div>
            {renderExtra?.(seat)}
          </li>
        )
      })}
    </ul>
  )
}
