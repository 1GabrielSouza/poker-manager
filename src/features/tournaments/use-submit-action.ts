import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { submitAction, type ActionIntent, type SubmitActionInput } from './api'
import { describeError } from './errors'
import { tournamentQueryKey } from './use-tournament'

export type ActionFeedback =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'accepted'; message: string }
  | { kind: 'rejected'; message: string }

interface Options {
  tournamentId: string
  /** Versão do estado que a tela está mostrando (controle de concorrência). */
  version: number | undefined
  deviceId?: string
}

/**
 * Envia ações e informa o resultado. Nunca mostra uma ação como confirmada
 * antes da resposta do servidor (CLAUDE.md, seção 9). Depois de qualquer
 * resposta, recarrega o snapshot oficial.
 */
export function useSubmitAction({ tournamentId, version, deviceId }: Options) {
  const queryClient = useQueryClient()
  const [feedback, setFeedback] = useState<ActionFeedback>({ kind: 'idle' })

  const mutation = useMutation({
    mutationFn: (args: { action: ActionIntent; adjustment?: SubmitActionInput['adjustment'] }) => {
      if (version === undefined) throw new Error('Mesa ainda carregando.')
      return submitAction({
        tournamentId,
        expectedVersion: version,
        action: args.action,
        ...(deviceId ? { deviceId } : {}),
        ...(args.adjustment ? { adjustment: args.adjustment } : {}),
      })
    },
    onMutate: () => {
      setFeedback({ kind: 'pending' })
    },
    onSuccess: () => {
      setFeedback({ kind: 'accepted', message: 'Ação registrada.' })
    },
    onError: (error) => {
      setFeedback({ kind: 'rejected', message: describeError(error) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tournamentQueryKey(tournamentId) })
    },
  })

  return {
    submit: (action: ActionIntent, adjustment?: SubmitActionInput['adjustment']) => {
      mutation.mutate(adjustment ? { action, adjustment } : { action })
    },
    submitAsync: (action: ActionIntent, adjustment?: SubmitActionInput['adjustment']) =>
      mutation.mutateAsync(adjustment ? { action, adjustment } : { action }),
    pending: mutation.isPending,
    feedback,
  }
}
