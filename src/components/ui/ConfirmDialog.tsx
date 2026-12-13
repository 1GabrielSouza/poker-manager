import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react'

import { Button } from './Button'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  /** Exige motivo (operações auditadas). */
  requireReason?: boolean
  danger?: boolean
  pending?: boolean
  error?: string | null
  onConfirm: (reason: string) => void
  onCancel: () => void
}

/**
 * Confirmação de ações de alto impacto (CLAUDE.md, seção 9). Usa <dialog>
 * nativo: foco preso no diálogo, Esc fecha e o foco volta ao gatilho.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  requireReason = false,
  danger = false,
  pending = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  const titleId = useId()
  const descriptionId = useId()
  const reasonId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setReason('')
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const reasonValid = !requireReason || reason.trim().length >= 3

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (reasonValid && !pending) onConfirm(reason.trim())
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      className="bg-surface-900 border-surface-600 m-auto w-[min(100%-2rem,28rem)] rounded-xl border p-0 text-zinc-100 backdrop:bg-black/70"
    >
      <form onSubmit={submit} className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={descriptionId} className="text-muted">
          {description}
        </p>
        {requireReason && (
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className="text-sm font-medium">
              Motivo (fica registrado na auditoria)
            </label>
            <textarea
              id={reasonId}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
              }}
              minLength={3}
              maxLength={500}
              required
              rows={3}
              className="border-surface-600 bg-surface-950 rounded-lg border p-3 text-base"
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-danger-text text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            disabled={!reasonValid || pending}
          >
            {pending ? 'Enviando…' : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
