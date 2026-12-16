import type { ReactNode } from 'react'

type Tone = 'info' | 'success' | 'warning' | 'error'

const TONES: Record<Tone, string> = {
  info: 'border-surface-600 text-zinc-100',
  success: 'border-felt-700 text-felt-300',
  warning: 'border-gold-500/60 text-warning-text',
  error: 'border-red-400/60 text-danger-text',
}

interface NoticeProps {
  tone?: Tone
  children: ReactNode
  className?: string
}

/**
 * Mensagem de estado. Erros usam role="alert" (anunciados na hora); os demais,
 * role="status" (anunciados sem interromper).
 */
export function Notice({ tone = 'info', children, className = '' }: NoticeProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`bg-surface-900 rounded-lg border px-4 py-3 text-sm ${TONES[tone]} ${className}`}
    >
      {children}
    </div>
  )
}
