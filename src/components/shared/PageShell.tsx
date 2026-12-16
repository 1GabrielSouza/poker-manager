import { useEffect, useRef, type ReactNode } from 'react'

const APP_NAME = 'Poker Manager'

// Na primeira tela o foco fica onde o navegador colocou; nas navegações
// seguintes vai para o conteúdo, para leitores de tela anunciarem a nova página.
let hasRenderedPage = false

interface PageShellProps {
  /** Título da página (aba e leitores de tela). Omitido: só o nome do app. */
  title?: string
  children: ReactNode
}

export function PageShell({ title, children }: PageShellProps) {
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])

  useEffect(() => {
    if (hasRenderedPage) {
      mainRef.current?.focus()
    }
    hasRenderedPage = true
  }, [])

  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 py-8 outline-none sm:px-8 sm:py-12"
    >
      {children}
    </main>
  )
}
