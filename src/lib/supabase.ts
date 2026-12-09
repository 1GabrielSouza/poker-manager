import { createClient, type SupabaseClient } from '@supabase/supabase-js'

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
