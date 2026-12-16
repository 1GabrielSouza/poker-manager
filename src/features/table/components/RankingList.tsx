import { formatChips } from '@/lib/chips'

import type { RankingEntry } from '../view-model'

export function RankingList({ entries }: { entries: RankingEntry[] }) {
  return (
    <ol className="flex flex-col gap-2" aria-label="Classificação">
      {entries.map((entry) => (
        <li
          key={entry.playerId}
          className="bg-surface-950 flex items-center justify-between rounded-lg px-3 py-2"
        >
          <span>
            <span className={`font-semibold ${entry.position === 1 ? 'text-gold-400' : ''}`}>
              {entry.position ? `${String(entry.position)}º` : '—'}
            </span>{' '}
            {entry.name}
          </span>
          <span className="tabular-nums">{formatChips(entry.stack)}</span>
        </li>
      ))}
    </ol>
  )
}
