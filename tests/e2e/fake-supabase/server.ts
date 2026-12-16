/**
 * Supabase falso para os testes e2e. NÃO é usado em produção.
 *
 * - Banco: PGlite com o stub do Supabase e TODAS as migrations reais.
 * - REST: só as consultas que o app faz, executadas como `authenticated`
 *   com o `sub` da sessão — ou seja, sob as políticas RLS reais.
 * - Edge Functions: os núcleos reais (supabase/functions/_shared) com o
 *   backend SQL equivalente ao de produção.
 * - Auth: senha (conta de organizador semeada), cadastro e sessão anônima.
 * - Realtime: indisponível de propósito; o app usa a consulta de reserva.
 *
 * Executar: node --experimental-strip-types tests/e2e/fake-supabase/server.ts
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

import type { AuthUser } from '../../../supabase/functions/_shared/backend.ts'
import { handleAdminDevice } from '../../../supabase/functions/_shared/admin-device.ts'
import { handleApplyAction } from '../../../supabase/functions/_shared/apply-action.ts'
import { handleCreateTournament } from '../../../supabase/functions/_shared/create-tournament.ts'
import type { HandlerResult } from '../../../supabase/functions/_shared/http.ts'
import { handleJoinTournament } from '../../../supabase/functions/_shared/join-tournament.ts'
import { handleManageEntry } from '../../../supabase/functions/_shared/manage-entry.ts'
import { createPgBackend } from '../../../supabase/tests/pg-backend.ts'
import { createTestDatabase, runAs } from '../../../supabase/tests/test-db.ts'
import { E2E_ORGANIZER, FAKE_SUPABASE_PORT } from './accounts.ts'

interface FakeUser {
  id: string
  email: string | null
  password: string | null
  isAnonymous: boolean
}

const db = await createTestDatabase()
const users = new Map<string, FakeUser>()
const accessTokens = new Map<string, string>() // token → userId
const refreshTokens = new Map<string, string>()

async function createUser(email: string | null, password: string | null): Promise<FakeUser> {
  const user: FakeUser = { id: randomUUID(), email, password, isAnonymous: email === null }
  users.set(user.id, user)
  await db.query('insert into auth.users (id, is_anonymous) values ($1, $2)', [
    user.id,
    user.isAnonymous,
  ])
  return user
}

await createUser(E2E_ORGANIZER.email, E2E_ORGANIZER.password)

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function userJson(user: FakeUser) {
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email ?? '',
    is_anonymous: user.isAnonymous,
    app_metadata: { provider: user.isAnonymous ? 'anonymous' : 'email' },
    user_metadata: {},
    identities: [],
    created_at: new Date().toISOString(),
  }
}

function sessionFor(user: FakeUser) {
  const expiresIn = 3600
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn
  const accessToken = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
    sub: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email ?? '',
    is_anonymous: user.isAnonymous,
    exp: expiresAt,
  })}.e2e`
  const refreshToken = randomBytes(16).toString('hex')
  accessTokens.set(accessToken, user.id)
  refreshTokens.set(refreshToken, user.id)
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: expiresAt,
    refresh_token: refreshToken,
    user: userJson(user),
  }
}

function userFromRequest(req: IncomingMessage): FakeUser | null {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')
  const userId = match?.[1] ? accessTokens.get(match[1]) : undefined
  return userId ? (users.get(userId) ?? null) : null
}

function resolveUser(jwt: string): AuthUser | null {
  const userId = accessTokens.get(jwt)
  const user = userId ? users.get(userId) : undefined
  return user ? { id: user.id, isAnonymous: user.isAnonymous } : null
}

const backend = createPgBackend({ db, resolveUser, now: () => new Date() })

const functions: Record<string, (jwt: string | null, body: unknown) => Promise<HandlerResult>> = {
  'create-tournament': (jwt, body) => handleCreateTournament(backend, jwt, body),
  'apply-action': (jwt, body) => handleApplyAction(backend, jwt, body),
  'join-tournament': (jwt, body) => handleJoinTournament(backend, jwt, body),
  'admin-device': (jwt, body) => handleAdminDevice(backend, jwt, body),
  'manage-entry': (jwt, body) => handleManageEntry(backend, jwt, body),
}

// Somente as tabelas/colunas que o app consulta.
const READABLE: Record<string, readonly string[]> = {
  tournaments: ['id', 'organizer_id', 'name', 'status', 'version', 'state', 'updated_at'],
  player_devices: ['player_id', 'tournament_id', 'user_id', 'claimed_at'],
}

async function restSelect(table: string, params: URLSearchParams, user: FakeUser | null) {
  const allowed = READABLE[table]
  if (!allowed) return { status: 404, body: { message: 'tabela não suportada no e2e' } }
  const columns = (params.get('select') ?? '*').split(',').map((c) => c.trim())
  if (columns.some((c) => !allowed.includes(c))) {
    return { status: 400, body: { message: 'coluna não suportada no e2e' } }
  }
  const where: string[] = []
  const values: string[] = []
  let order = ''
  for (const [key, value] of params) {
    if (key === 'select') continue
    if (key === 'order') {
      const [column, direction] = value.split('.')
      if (!column || !allowed.includes(column)) return { status: 400, body: { message: 'order' } }
      order = ` order by ${column} ${direction === 'desc' ? 'desc' : 'asc'}`
      continue
    }
    if (!allowed.includes(key) || !value.startsWith('eq.')) {
      return { status: 400, body: { message: `filtro não suportado: ${key}` } }
    }
    values.push(value.slice(3))
    where.push(`${key}::text = $${String(values.length)}`)
  }
  const sql = `select ${columns.join(', ')} from public.${table}${
    where.length ? ` where ${where.join(' and ')}` : ''
  }${order}`
  try {
    // RLS real: papel authenticated com o sub da sessão (ou anon sem sessão).
    const rows = await runAs(db, user ? 'authenticated' : 'anon', user?.id ?? null, () =>
      db.query(sql, values),
    )
    return { status: 200, body: rows.rows }
  } catch (error) {
    return { status: 401, body: { code: '42501', message: (error as Error).message } }
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? (JSON.parse(text) as unknown) : {}
}

function send(req: IncomingMessage, res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, {
    'Access-Control-Allow-Origin': req.headers.origin ?? '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
    'Access-Control-Expose-Headers': 'Content-Range',
    'Content-Type': 'application/json',
  })
  res.end(body === undefined ? undefined : JSON.stringify(body))
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname
    if (req.method === 'OPTIONS') {
      send(req, res, 204)
      return
    }
    if (path === '/health') {
      send(req, res, 200, { ok: true })
      return
    }

    // ---- Auth ----
    if (path === '/auth/v1/token' && req.method === 'POST') {
      const body = (await readBody(req)) as Record<string, string>
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const userId = refreshTokens.get(body.refresh_token ?? '')
        const user = userId ? users.get(userId) : undefined
        if (user) send(req, res, 200, sessionFor(user))
        else
          send(req, res, 400, {
            error: 'invalid_grant',
            error_description: 'Invalid Refresh Token',
          })
        return
      }
      const user = [...users.values()].find(
        (u) => u.email === body.email && u.password === body.password,
      )
      if (user) {
        send(req, res, 200, sessionFor(user))
      } else {
        send(req, res, 400, {
          code: 'invalid_credentials',
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
          msg: 'Invalid login credentials',
        })
      }
      return
    }
    if (path === '/auth/v1/signup' && req.method === 'POST') {
      const body = (await readBody(req)) as Record<string, string | undefined>
      const user = await createUser(body.email ?? null, body.password ?? null)
      send(req, res, 200, sessionFor(user))
      return
    }
    if (path === '/auth/v1/user' && req.method === 'GET') {
      const user = userFromRequest(req)
      if (user) send(req, res, 200, userJson(user))
      else send(req, res, 401, { msg: 'invalid JWT' })
      return
    }
    if (path === '/auth/v1/logout') {
      send(req, res, 204)
      return
    }

    // ---- REST (somente leitura, sob RLS) ----
    const rest = /^\/rest\/v1\/([a-z_]+)$/.exec(path)
    if (rest?.[1] && req.method === 'GET') {
      const result = await restSelect(rest[1], url.searchParams, userFromRequest(req))
      send(req, res, result.status, result.body)
      return
    }

    // ---- Edge Functions ----
    const fn = /^\/functions\/v1\/([a-z-]+)$/.exec(path)
    const handler = fn?.[1] ? functions[fn[1]] : undefined
    if (handler && req.method === 'POST') {
      const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')
      try {
        const result = await handler(match?.[1] ?? null, await readBody(req))
        send(req, res, result.status, result.body)
        return
      } catch (error) {
        console.error('[fake-supabase] erro na função', fn?.[1], error)
        send(req, res, 500, { error: { code: 'INTERNAL', message: 'Erro inesperado.' } })
        return
      }
    }

    {
      send(req, res, 404, {
        message: `rota não suportada no e2e: ${req.method ?? ''} ${path}`,
      })
      return
    }
  })()
})

server.listen(FAKE_SUPABASE_PORT, '127.0.0.1', () => {
  console.log(`[fake-supabase] ouvindo em http://127.0.0.1:${String(FAKE_SUPABASE_PORT)}`)
})
