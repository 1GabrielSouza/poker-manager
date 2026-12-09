/** Utilitários HTTP compartilhados (Web APIs padrão: funcionam em Deno e Node). */

export interface HandlerResult {
  status: number
  body: unknown
}

export interface ErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> }
}

// Autenticação por cabeçalho Authorization (sem cookies), então CORS aberto
// não expõe sessões de terceiros.
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function ok(body: unknown, status = 200): HandlerResult {
  return { status, body }
}

export function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): HandlerResult {
  const body: ErrorBody = { error: details ? { code, message, details } : { code, message } }
  return { status, body }
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match?.[1]?.trim() ?? null
}

export function toResponse(result: HandlerResult): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Casca comum das funções: CORS, método, JSON e erros inesperados. */
export async function serveJson(
  request: Request,
  handler: (jwt: string | null, body: unknown) => Promise<HandlerResult>,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return toResponse(fail(405, 'METHOD_NOT_ALLOWED', 'Use POST.'))
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return toResponse(fail(400, 'BAD_REQUEST', 'Corpo JSON inválido.'))
  }
  try {
    return toResponse(await handler(bearerToken(request), body))
  } catch (error) {
    // Registra sem dados sensíveis; o cliente recebe mensagem genérica.
    console.error('Erro inesperado na função', error instanceof Error ? error.name : 'desconhecido')
    return toResponse(fail(500, 'INTERNAL', 'Erro inesperado. Tente novamente.'))
  }
}
