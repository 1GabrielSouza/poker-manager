import type { ReactNode } from 'react'

interface CardProps {
  title?: string
  /** Ações à direita do título. */
  actions?: ReactNode
  children: ReactNode
  className?: string
}

export function Card({ title, actions, children, className = '' }: CardProps) {
  return (
    <section
      className={`border-surface-600 bg-surface-900 rounded-xl border p-4 sm:p-5 ${className}`}
      aria-label={title}
    >
      {(title ?? actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
