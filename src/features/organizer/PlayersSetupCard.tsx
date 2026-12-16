import { Trash2 } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field } from '@/components/ui/Field'
import { MAX_PLAYERS, MIN_PLAYERS, type TournamentState } from '@/features/poker-engine'
import type { ActionIntent } from '@/features/tournaments/api'

interface PlayersSetupCardProps {
  state: TournamentState
  canAct: boolean
  pending: boolean
  submit: (action: ActionIntent) => void
}

/** Preparação (5.2/5.6): cadastro na ordem dos lugares, botão inicial e início. */
export function PlayersSetupCard({ state, canAct, pending, submit }: PlayersSetupCardProps) {
  const [name, setName] = useState('')
  const [button, setButton] = useState('')
  const players = state.players
  const disabled = !canAct || pending
  const buttonPlayer = players.some((p) => p.id === button) ? button : (players[0]?.id ?? '')

  const add = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) return
    submit({ type: 'ADD_PLAYER', name: name.trim() })
    setName('')
  }

  const drawButton = () => {
    const index = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0
    const drawn = players[index % players.length]
    if (drawn) setButton(drawn.id)
  }

  return (
    <Card title="Jogadores">
      <p className="text-muted mb-3 text-sm">
        Cadastre na ordem dos lugares da mesa física (sentido horário). De {MIN_PLAYERS} a{' '}
        {MAX_PLAYERS} jogadores.
      </p>
      <form className="mb-4 flex items-end gap-2" onSubmit={add}>
        <Field
          label="Nome do jogador"
          className="flex-1"
          maxLength={40}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
          }}
        />
        <Button type="submit" disabled={disabled || !name.trim() || players.length >= MAX_PLAYERS}>
          Adicionar
        </Button>
      </form>

      {players.length > 0 && (
        <ol className="mb-4 flex flex-col gap-2">
          {players.map((player, index) => (
            <li
              key={player.id}
              className="bg-surface-950 flex items-center justify-between gap-2 rounded-lg px-3 py-1"
            >
              <span>
                <span className="text-muted mr-2 tabular-nums">{index + 1}.</span>
                {player.name}
              </span>
              <Button
                variant="ghost"
                aria-label={`Remover ${player.name}`}
                disabled={disabled}
                onClick={() => {
                  submit({ type: 'REMOVE_PLAYER', playerId: player.id })
                }}
              >
                <Trash2 aria-hidden="true" className="size-5" />
              </Button>
            </li>
          ))}
        </ol>
      )}

      {players.length >= MIN_PLAYERS && (
        <div className="border-surface-600 flex flex-col gap-3 border-t pt-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor="button-player" className="text-sm font-medium">
                Botão (dealer) na primeira mão
              </label>
              <select
                id="button-player"
                value={buttonPlayer}
                onChange={(e) => {
                  setButton(e.target.value)
                }}
                className="border-surface-600 bg-surface-950 min-h-12 rounded-lg border px-3"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <Button variant="secondary" onClick={drawButton}>
              Sortear
            </Button>
          </div>
          <Button
            size="lg"
            disabled={disabled || !buttonPlayer}
            onClick={() => {
              submit({ type: 'START_TOURNAMENT', buttonPlayerId: buttonPlayer })
            }}
          >
            Iniciar torneio
          </Button>
        </div>
      )}
    </Card>
  )
}
