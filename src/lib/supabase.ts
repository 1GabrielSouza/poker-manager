import { createClient, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'

import { readSupabaseEnv } from '@/lib/env'

/**
 * Cliente Supabase do navegador. Usa somente a chave pública: o acesso aos
 * dados é limitado pela RLS e toda escrita passa pelas Edge Functions.
 */
let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!client) {
    const { url, anonKey } = readSupabaseEnv(import.meta.env)
    client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  }
  return client
}

export interface FunctionErrorBody {
  error: { code: string; message: string }
}

/** Chama uma Edge Function com a sessão atual e devolve o corpo JSON. */
export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const result = await getSupabase().functions.invoke<T>(name, { body })
  // O SDK tipa o erro como `any`; normaliza para Error.
  const failure: unknown = result.error
  if (failure) {
    throw failure instanceof Error ? failure : new Error(`Falha ao chamar a função ${name}.`)
  }
  if (result.data === null) {
    throw new Error(`Resposta vazia da função ${name}.`)
  }
  return result.data
}

export type FunctionCallResult =
  { ok: true; data: unknown } | { ok: false; status: number; code: string; message: string }

/**
 * Chama uma Edge Function e devolve erros HTTP de forma estruturada (código
 * e mensagem do servidor). Falhas de rede continuam lançando exceção.
 */
export async function callFunction(
  name: string,
  body: Record<string, unknown>,
): Promise<FunctionCallResult> {
  const result = await getSupabase().functions.invoke(name, { body })
  const failure: unknown = result.error
  if (!failure) {
    return { ok: true, data: result.data as unknown }
  }
  if (failure instanceof FunctionsHttpError) {
    const response = failure.context as Response
    const parsed: unknown = await response.json().catch(() => null)
    const error =
      typeof parsed === 'object' && parsed !== null && 'error' in parsed ? parsed.error : null
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
        : 'HTTP_ERROR'
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : `Erro ${String(response.status)} na função ${name}.`
    return { ok: false, status: response.status, code, message }
  }
  throw failure instanceof Error ? failure : new Error(`Falha ao chamar a função ${name}.`)
}
