import type { ReactNode } from 'react'
import { Link } from 'react-router'

export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link to="/" className="text-lg font-semibold tracking-tight">
        Poker <span className="text-felt-400">Manager</span>
      </Link>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}
