import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-action text-on-action hover:bg-action-hover',
  secondary: 'border border-surface-600 bg-surface-800 text-zinc-100 hover:bg-surface-700',
  danger: 'bg-danger text-on-danger hover:bg-danger-hover',
  ghost: 'text-zinc-100 hover:bg-surface-800',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  /** Botões grandes para ações durante a partida (área de toque ≥ 56px). */
  size?: 'md' | 'lg'
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const sizing = size === 'lg' ? 'min-h-14 px-5 text-lg' : 'min-h-12 px-4'
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sizing} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  )
}
