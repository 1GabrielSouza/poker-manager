import { useState } from 'react'
import { renderSVG } from 'uqr'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Notice } from '@/components/ui/Notice'
import { buildJoinUrl } from '@/features/entry/join-link'
import { readJoinToken, saveJoinToken } from '@/features/entry/join-token-cache'
import { createEntryTransport } from '@/features/entry/transport'
import { describeError } from '@/features/tournaments/errors'

interface JoinQrCardProps {
  tournamentId: string
  deviceId: string
  canAct: boolean
}

/**
 * QR Code de entrada. O servidor só guarda o hash do token: o QR é reexibido
 * a partir da cópia local deste dispositivo; sem ela, gera-se um novo.
 */
export function JoinQrCard({ tournamentId, deviceId, canAct }: JoinQrCardProps) {
  const [token, setToken] = useState(() => readJoinToken(window.localStorage, tournamentId))
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const url = token ? buildJoinUrl(window.location.origin, tournamentId, token) : null
  // SVG gerado localmente a partir da URL (sem conteúdo externo).
  const svg = url
    ? renderSVG(url, { border: 2, whiteColor: '#ffffff', blackColor: '#000000' })
    : null

  const rotate = async () => {
    setPending(true)
    setError(null)
    try {
      const next = await createEntryTransport(tournamentId, deviceId).rotateJoinToken()
      saveJoinToken(window.localStorage, tournamentId, next)
      setToken(next)
      setConfirming(false)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card
      title="Entrada dos jogadores"
      actions={
        <Button
          variant="secondary"
          disabled={!canAct}
          onClick={() => {
            setError(null)
            setConfirming(true)
          }}
        >
          Gerar novo QR
        </Button>
      }
    >
      {svg && url ? (
        <div className="flex flex-col items-center gap-3">
          <div
            role="img"
            aria-label="QR Code de entrada no torneio"
            className="w-64 max-w-full shrink-0 overflow-hidden rounded-lg bg-white [&>svg]:h-auto [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div className="flex w-full min-w-0 flex-col gap-2">
            <p className="text-muted text-sm">
              Os jogadores escaneiam o código e escolhem o próprio nome. Link de entrada:
            </p>
            <code data-testid="join-url" className="bg-surface-950 rounded p-2 text-sm break-all">
              {url}
            </code>
            <Button
              variant="ghost"
              onClick={() => {
                // Indisponível fora de HTTPS: o link continua visível para copiar.
                if (!('clipboard' in navigator)) return
                void navigator.clipboard.writeText(url).then(() => {
                  setCopied(true)
                })
              }}
            >
              {copied ? 'Link copiado' : 'Copiar link'}
            </Button>
          </div>
        </div>
      ) : (
        <Notice tone="warning">
          O QR deste torneio não está salvo neste dispositivo. Gere um novo para exibi-lo (o
          anterior deixará de funcionar).
        </Notice>
      )}
      {error && !confirming && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
      <ConfirmDialog
        open={confirming}
        title="Gerar um novo QR?"
        description="O QR atual deixará de funcionar para quem ainda não entrou. Quem já entrou continua na mesa."
        confirmLabel="Gerar novo QR"
        pending={pending}
        error={error}
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={() => void rotate()}
      />
    </Card>
  )
}
