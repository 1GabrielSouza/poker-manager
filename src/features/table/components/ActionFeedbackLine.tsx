import type { ActionFeedback } from '@/features/tournaments/use-submit-action'

const STYLES: Record<ActionFeedback['kind'], string> = {
  idle: '',
  pending: 'text-muted',
  accepted: 'text-felt-400',
  rejected: 'text-danger-text',
}

/**
 * Resultado da última ação: pendente → aceita/rejeitada, sempre conforme a
 * resposta do servidor. Região viva para leitores de tela.
 */
export function ActionFeedbackLine({ feedback }: { feedback: ActionFeedback }) {
  const text =
    feedback.kind === 'pending'
      ? 'Enviando ação…'
      : feedback.kind === 'idle'
        ? ''
        : feedback.message
  return (
    <p aria-live="polite" role="status" className={`min-h-6 text-sm ${STYLES[feedback.kind]}`}>
      {text}
    </p>
  )
}
