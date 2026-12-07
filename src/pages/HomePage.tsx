import { PageShell } from '@/components/shared/PageShell'

export function HomePage() {
  return (
    <PageShell>
      <div className="flex flex-1 flex-col justify-center gap-6">
        <span className="border-gold-500/40 text-gold-400 w-fit rounded-full border px-3 py-1 text-xs font-medium tracking-wide uppercase">
          No-Limit Texas Hold&apos;em
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Poker <span className="text-felt-400">Manager</span>
        </h1>
        <p className="max-w-prose text-lg text-zinc-400">
          Controle digital de fichas, apostas e blinds para torneios presenciais. As cartas e as
          fichas continuam na mesa; o registro fica no aplicativo.
        </p>
        <p className="border-surface-600 bg-surface-900 w-fit rounded-lg border px-4 py-3 text-sm text-zinc-300">
          Em desenvolvimento: a criação de torneios ainda não está disponível.
        </p>
      </div>
    </PageShell>
  )
}
