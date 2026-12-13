import { Link } from 'react-router'

import { PageShell } from '@/components/shared/PageShell'

export function HomePage() {
  return (
    <PageShell>
      <div className="flex flex-1 flex-col justify-center gap-6">
        <span className="border-gold-500/40 text-gold-400 w-fit rounded-full border px-3 py-1 text-sm font-medium tracking-wide uppercase">
          No-Limit Texas Hold&apos;em
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Poker <span className="text-felt-400">Manager</span>
        </h1>
        <p className="text-muted max-w-prose text-lg">
          Controle digital de fichas, apostas e blinds para torneios presenciais. As cartas e as
          fichas continuam na mesa; o registro fica no aplicativo.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            to="/organizador"
            className="bg-action text-on-action hover:bg-action-hover inline-flex min-h-12 items-center justify-center rounded-lg px-5 font-medium transition-colors"
          >
            Sou organizador
          </Link>
        </div>
        <p className="text-muted max-w-prose">
          Vai jogar? Escaneie o QR Code mostrado pelo organizador para entrar na mesa.
        </p>
      </div>
    </PageShell>
  )
}
