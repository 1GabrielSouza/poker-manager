import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Notice } from '@/components/ui/Notice'
import type { AdminSessionStatus } from '@/features/admin-device/admin-session'
import { describeError } from '@/features/tournaments/errors'

interface DeviceBannerProps {
  status: AdminSessionStatus
  onTakeControl: (reason: string) => Promise<void>
}

const MESSAGES: Record<
  AdminSessionStatus['kind'],
  { tone: 'info' | 'success' | 'warning' | 'error'; text: string }
> = {
  idle: { tone: 'info', text: 'Conectando…' },
  registering: { tone: 'info', text: 'Registrando este dispositivo…' },
  unregistered: {
    tone: 'warning',
    text: 'Sem conexão com o servidor. Tentando registrar este dispositivo…',
  },
  online: { tone: 'success', text: 'Este dispositivo controla a mesa.' },
  reconnecting: { tone: 'warning', text: 'Conexão instável. Tentando reconectar…' },
  'offline-authority': {
    tone: 'warning',
    text: 'Sem conexão há mais de 15 s. Os jogadores não conseguem agir; o registro offline ainda não está disponível.',
  },
  'read-only': {
    tone: 'warning',
    text: 'Somente leitura: outro dispositivo controla esta mesa.',
  },
  revoked: {
    tone: 'error',
    text: 'O controle da mesa passou para outro dispositivo. Este agora é somente leitura.',
  },
}

/** Situação do dispositivo administrativo (5.8) e transferência explícita. */
export function DeviceBanner({ status, onTakeControl }: DeviceBannerProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const message = MESSAGES[status.kind]
  const canTransfer = status.kind === 'read-only' || status.kind === 'revoked'

  return (
    <>
      <Notice tone={message.tone} className="flex flex-wrap items-center justify-between gap-3">
        <span>{message.text}</span>
        {canTransfer && (
          <Button
            variant="secondary"
            onClick={() => {
              setError(null)
              setOpen(true)
            }}
          >
            Assumir o controle aqui
          </Button>
        )}
      </Notice>
      <ConfirmDialog
        open={open}
        title="Assumir o controle da mesa?"
        description="O dispositivo atual perderá o controle imediatamente e passará a ser somente leitura."
        confirmLabel="Assumir o controle"
        requireReason
        pending={pending}
        error={error}
        onCancel={() => {
          setOpen(false)
        }}
        onConfirm={(reason) => {
          setPending(true)
          onTakeControl(reason)
            .then(() => {
              setOpen(false)
            })
            .catch((err: unknown) => {
              setError(describeError(err))
            })
            .finally(() => {
              setPending(false)
            })
        }}
      />
    </>
  )
}
