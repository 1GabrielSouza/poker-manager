import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PGlite } from '@electric-sql/pglite'

const here = import.meta.dirname

/** Postgres em memória com o stub do Supabase e todas as migrations aplicadas. */
export async function createTestDatabase(): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(readFileSync(join(here, 'supabase-stub.sql'), 'utf8'))
  const migrationsDir = join(here, '../migrations')
  for (const file of readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  }
  return db
}

export type DbRole = 'anon' | 'authenticated' | 'service_role'

/** Executa `fn` com o papel e o usuário (claim `sub`) informados. */
export async function runAs<T>(
  db: PGlite,
  role: DbRole,
  userId: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ''])
  await db.exec(`set role ${role}`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
