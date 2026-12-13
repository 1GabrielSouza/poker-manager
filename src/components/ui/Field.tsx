import { useId, type ComponentPropsWithRef } from 'react'

interface FieldProps extends ComponentPropsWithRef<'input'> {
  label: string
  error?: string | undefined
  hint?: string | undefined
}

/** Campo com rótulo, dica e erro associados para leitores de tela. */
export function Field({ label, error, hint, id, className = '', ...props }: FieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ')

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="border-surface-600 bg-surface-950 min-h-12 rounded-lg border px-3 text-base text-zinc-100 aria-invalid:border-red-400"
        {...props}
      />
      {hint && (
        <p id={hintId} className="text-muted text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-danger-text text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
