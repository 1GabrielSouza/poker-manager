export interface SupabaseEnv {
  url: string
  anonKey: string
}

export class EnvError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnvError'
  }
}

/**
 * Normaliza a URL do projeto: aceita a URL base ou a URL da API REST
 * (`.../rest/v1/`), que costuma ser copiada do painel por engano.
 */
export function normalizeSupabaseUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new EnvError('VITE_SUPABASE_URL não é uma URL válida.')
  }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new EnvError('VITE_SUPABASE_URL deve usar https.')
  }
  const path = url.pathname.replace(/\/+$/, '')
  if (path !== '' && path !== '/rest/v1') {
    throw new EnvError('VITE_SUPABASE_URL deve ser a URL base do projeto (sem caminho).')
  }
  return url.origin
}

/**
 * Lê e valida as variáveis públicas do Supabase. Recusa chaves secretas: a
 * chave `service_role`/`sb_secret_` nunca pode chegar ao navegador.
 */
export function readSupabaseEnv(env: Record<string, string | undefined>): SupabaseEnv {
  const rawUrl = env.VITE_SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!rawUrl || !anonKey) {
    throw new EnvError(
      'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY em .env.local (veja .env.example).',
    )
  }
  if (anonKey.startsWith('sb_secret_') || jwtRole(anonKey) === 'service_role') {
    throw new EnvError('VITE_SUPABASE_ANON_KEY contém uma chave secreta. Use a chave pública.')
  }
  return { url: normalizeSupabaseUrl(rawUrl), anonKey }
}

function jwtRole(token: string): string | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const parsed: unknown = JSON.parse(json)
    if (parsed && typeof parsed === 'object' && 'role' in parsed) {
      return String(parsed.role)
    }
  } catch {
    return null
  }
  return null
}
