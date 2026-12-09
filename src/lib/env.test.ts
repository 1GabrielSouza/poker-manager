import { describe, expect, it } from 'vitest'

import { EnvError, normalizeSupabaseUrl, readSupabaseEnv } from './env'

function fakeJwt(payload: object): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.assinatura`
}

describe('normalizeSupabaseUrl', () => {
  it('aceita a URL base', () => {
    expect(normalizeSupabaseUrl('https://abc.supabase.co')).toBe('https://abc.supabase.co')
    expect(normalizeSupabaseUrl(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co')
  })

  it('remove o caminho /rest/v1 copiado do painel', () => {
    expect(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co')
  })

  it('rejeita outros caminhos, http remoto e texto inválido', () => {
    expect(() => normalizeSupabaseUrl('https://abc.supabase.co/auth/v1')).toThrow(EnvError)
    expect(() => normalizeSupabaseUrl('http://abc.supabase.co')).toThrow(EnvError)
    expect(() => normalizeSupabaseUrl('abc')).toThrow(EnvError)
  })

  it('permite http em ambiente local', () => {
    expect(normalizeSupabaseUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321')
  })
})

describe('readSupabaseEnv', () => {
  const url = 'https://abc.supabase.co'

  it('exige as duas variáveis', () => {
    expect(() => readSupabaseEnv({})).toThrow(EnvError)
    expect(() => readSupabaseEnv({ VITE_SUPABASE_URL: url })).toThrow(EnvError)
  })

  it('aceita chave publishable e JWT anon', () => {
    expect(
      readSupabaseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_publishable_x' }),
    ).toEqual({ url, anonKey: 'sb_publishable_x' })
    const anon = fakeJwt({ role: 'anon' })
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon }).anonKey).toBe(
      anon,
    )
  })

  it('recusa chaves secretas', () => {
    expect(() =>
      readSupabaseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_secret_x' }),
    ).toThrow(/chave secreta/)
    expect(() =>
      readSupabaseEnv({
        VITE_SUPABASE_URL: url,
        VITE_SUPABASE_ANON_KEY: fakeJwt({ role: 'service_role' }),
      }),
    ).toThrow(/chave secreta/)
  })
})
