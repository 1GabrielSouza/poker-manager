import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { ensureSession } from '@/features/auth/session'
import { parseJoinUrl } from '@/features/entry/join-link'
import {
  claimSeat,
  fetchMyPlayerId,
  listJoinablePlayers,
  type JoinablePlayer,
} from '@/features/tournaments/api'
import { describeError } from '@/features/tournaments/errors'

type JoinState =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string }
  | { kind: 'choose'; players: JoinablePlayer[] }

/** Entrada pelo QR Code (5.8): sessão anônima → escolher o próprio nome. */
export function JoinPage() {
  const { tournamentId = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const link = parseJoinUrl(new URL(`${location.pathname}${location.hash}`, window.location.origin))
  const joinToken = link?.tournamentId === tournamentId ? link.joinToken : null
  const [loaded, setState] = useState<JoinState>({ kind: 'loading' })
  const state: JoinState = joinToken ? loaded : { kind: 'invalid' }
  const [choice, setChoice] = useState('')
  const [pending, setPending] = useState(false)
  const [claimError, setClaimError] = useState<string | null>(null)

  useEffect(() => {
    if (!joinToken) return
    // Objeto (e não variável solta) para a checagem sobreviver ao await.
    const lifecycle = { active: true }
    void (async () => {
      try {
        const session = await ensureSession()
        // Já vinculado neste aparelho: vai direto para a mesa.
        if (await fetchMyPlayerId(tournamentId, session.user.id)) {
          void navigate(`/mesa/${tournamentId}`, { replace: true })
          return
        }
        const players = await listJoinablePlayers(tournamentId, joinToken)
        if (lifecycle.active) setState({ kind: 'choose', players })
      } catch (err) {
        if (lifecycle.active) setState({ kind: 'error', message: describeError(err) })
      }
    })()
    return () => {
      lifecycle.active = false
    }
  }, [tournamentId, joinToken, navigate])

  const claim = async () => {
    if (!joinToken || !choice) return
    setPending(true)
    setClaimError(null)
    try {
      await claimSeat(tournamentId, joinToken, choice)
      void navigate(`/mesa/${tournamentId}`, { replace: true })
    } catch (err) {
      setClaimError(describeError(err))
      setPending(false)
    }
  }

  return (
    <PageShell title="Entrar na mesa">
      <AppHeader />
      <div className="mx-auto w-full max-w-md">
        <Card>
          <h1 className="mb-4 text-2xl font-semibold">Entrar na mesa</h1>
          {state.kind === 'loading' && <p role="status">Carregando…</p>}
          {state.kind === 'invalid' && (
            <Notice tone="error">
              Link de entrada inválido. Escaneie de novo o QR Code do organizador.
            </Notice>
          )}
          {state.kind === 'error' && <Notice tone="error">{state.message}</Notice>}
          {state.kind === 'choose' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void claim()
              }}
              className="flex flex-col gap-4"
            >
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2">Quem é você?</legend>
                {state.players.map((player) => (
                  <label
                    key={player.id}
                    className={`border-surface-600 flex min-h-14 items-center gap-3 rounded-lg border px-4 ${
                      player.claimed ? 'opacity-60' : 'has-checked:border-felt-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="player"
                      className="size-5"
                      value={player.id}
                      disabled={player.claimed}
                      checked={choice === player.id}
                      onChange={() => {
                        setChoice(player.id)
                      }}
                    />
                    <span className="flex-1">{player.name}</span>
                    {player.claimed && <span className="text-muted text-sm">já conectado</span>}
                  </label>
                ))}
              </fieldset>
              {claimError && <Notice tone="error">{claimError}</Notice>}
              <Button type="submit" size="lg" disabled={!choice || pending}>
                {pending ? 'Entrando…' : 'Entrar'}
              </Button>
              <p className="text-muted text-sm">
                Seu nome já aparece como conectado? Peça ao organizador para liberar o lugar.
              </p>
            </form>
          )}
        </Card>
      </div>
    </PageShell>
  )
}
