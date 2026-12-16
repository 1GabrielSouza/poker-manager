import { Link } from 'react-router'

import { PageShell } from '@/components/shared/PageShell'

export function NotFoundPage() {
  return (
    <PageShell title="Página não encontrada">
      <div className="flex flex-1 flex-col items-start justify-center gap-4">
        <p className="text-gold-400 text-sm font-medium">Erro 404</p>
        <h1 className="text-3xl font-semibold tracking-tight">Página não encontrada</h1>
        <p className="text-muted">O endereço acessado não existe ou foi removido.</p>
        <Link
          to="/"
          className="bg-action hover:bg-action-hover text-on-action mt-2 inline-flex min-h-12 items-center rounded-lg px-5 font-medium transition-colors"
        >
          Voltar ao início
        </Link>
      </div>
    </PageShell>
  )
}
