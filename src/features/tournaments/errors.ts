import { ApiError } from './api'

/** Mensagem clara para o usuário a partir de qualquer erro de chamada. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'STALE_STATE':
        return 'A mesa mudou enquanto você agia. Confira a situação atual e tente de novo.'
      case 'TABLE_OFFLINE':
        return 'Mesa em modo offline — fale com o organizador.'
      case 'NOT_YOUR_TURN':
        return 'Não é a sua vez.'
      default:
        return error.message
    }
  }
  if (error instanceof TypeError) {
    return 'Sem conexão com o servidor. Verifique a internet e tente de novo.'
  }
  return error instanceof Error && error.message ? error.message : 'Algo deu errado. Tente de novo.'
}
