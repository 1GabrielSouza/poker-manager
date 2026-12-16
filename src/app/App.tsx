import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router'

import { createQueryClient } from '@/app/query-client'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

// Telas carregadas sob demanda: o celular do jogador não baixa o painel do
// organizador (e vice-versa).
const router = createBrowserRouter([
  { path: '/', element: <HomePage /> },
  {
    path: '/login',
    lazy: async () => ({ Component: (await import('@/pages/LoginPage')).LoginPage }),
  },
  {
    path: '/organizador',
    lazy: async () => ({
      Component: (await import('@/pages/OrganizerHomePage')).OrganizerHomePage,
    }),
  },
  {
    path: '/organizador/novo',
    lazy: async () => ({
      Component: (await import('@/pages/NewTournamentPage')).NewTournamentPage,
    }),
  },
  {
    path: '/organizador/torneios/:tournamentId',
    lazy: async () => ({
      Component: (await import('@/pages/OrganizerPanelPage')).OrganizerPanelPage,
    }),
  },
  {
    path: '/entrar/:tournamentId',
    lazy: async () => ({ Component: (await import('@/pages/JoinPage')).JoinPage }),
  },
  {
    path: '/mesa/:tournamentId',
    lazy: async () => ({ Component: (await import('@/pages/PlayerTablePage')).PlayerTablePage }),
  },
  { path: '*', element: <NotFoundPage /> },
])

export function App() {
  const [queryClient] = useState(createQueryClient)

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
