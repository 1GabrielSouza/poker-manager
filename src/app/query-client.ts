import { QueryClient } from '@tanstack/react-query'

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
        refetchOnWindowFocus: true,
      },
      mutations: {
        // Ações de jogo nunca são reenviadas automaticamente: o reenvio
        // deve ser explícito e usar a mesma idempotency key.
        retry: 0,
      },
    },
  })
}
