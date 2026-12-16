import { formatChips } from '@/lib/chips'

import { STREET_LABELS, type TableView } from '../view-model'

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div className="bg-surface-950 rounded-lg px-3 py-2">
      <dt className="text-muted text-sm">{label}</dt>
      <dd className={`text-xl font-semibold tabular-nums ${highlight ? 'text-gold-400' : ''}`}>
        {value}
      </dd>
    </div>
  )
}

/** Situação da mesa: blinds, mão, rua, pote, aposta atual e jogador da vez. */
export function TableSummary({ view }: { view: TableView }) {
  const active = view.hand && view.hand.phase !== 'complete' ? view.hand : null
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-2">
        <Stat
          label={`Blinds · nível ${String(view.levelIndex + 1)}/${String(view.levelCount)}`}
          value={`${formatChips(view.blinds.smallBlind)} / ${formatChips(view.blinds.bigBlind)}`}
        />
        <Stat
          label={active ? `Mão ${String(active.number)}` : 'Mão'}
          value={
            active
              ? active.phase === 'showdown'
                ? 'Showdown'
                : STREET_LABELS[active.street]
              : 'Aguardando'
          }
        />
        <Stat label="Pote" value={formatChips(view.potTotal)} highlight />
        <Stat label="Aposta atual" value={formatChips(view.currentBet)} />
      </dl>
      {view.nextBlinds && (
        <p className="text-muted text-sm">
          Próxima mão: blinds {formatChips(view.nextBlinds.smallBlind)} /{' '}
          {formatChips(view.nextBlinds.bigBlind)}
        </p>
      )}
      <p aria-live="polite" className="text-base">
        {view.actor ? (
          <>
            Vez de <strong className="text-felt-400">{view.actor.name}</strong>
          </>
        ) : active?.phase === 'showdown' ? (
          'Showdown: o organizador confirma os vencedores.'
        ) : (
          'Nenhuma mão em andamento.'
        )}
      </p>
    </div>
  )
}
