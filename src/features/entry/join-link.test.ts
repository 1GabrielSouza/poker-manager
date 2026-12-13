import { describe, expect, it } from 'vitest'

import { buildJoinUrl, parseJoinUrl } from './join-link'

const ORIGIN = 'https://poker.example.com'
const TOURNAMENT = '11111111-1111-4111-8111-111111111111'
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde' // 43 caracteres

describe('buildJoinUrl', () => {
  it('coloca o token no fragmento (#), que não é enviado ao servidor', () => {
    const url = buildJoinUrl(ORIGIN, TOURNAMENT, TOKEN)
    expect(url).toBe(`${ORIGIN}/entrar/${TOURNAMENT}#${TOKEN}`)
    const parsed = new URL(url)
    expect(parsed.pathname).not.toContain(TOKEN)
    expect(parsed.search).toBe('')
  })

  it('rejeita torneio ou token inválidos', () => {
    expect(() => buildJoinUrl(ORIGIN, 'abc', TOKEN)).toThrow()
    expect(() => buildJoinUrl(ORIGIN, TOURNAMENT, 'token com espaço')).toThrow()
  })
})

describe('parseJoinUrl', () => {
  it('lê torneio e token de um link gerado', () => {
    expect(parseJoinUrl(buildJoinUrl(ORIGIN, TOURNAMENT, TOKEN))).toEqual({
      tournamentId: TOURNAMENT,
      joinToken: TOKEN,
    })
  })

  it.each([
    ['sem token', `${ORIGIN}/entrar/${TOURNAMENT}`],
    ['token na query', `${ORIGIN}/entrar/${TOURNAMENT}?t=${TOKEN}`],
    ['caminho errado', `${ORIGIN}/admin/${TOURNAMENT}#${TOKEN}`],
    ['torneio inválido', `${ORIGIN}/entrar/nao-e-uuid#${TOKEN}`],
    ['token curto', `${ORIGIN}/entrar/${TOURNAMENT}#abc`],
    ['texto qualquer', 'não é url'],
  ])('rejeita %s', (_label, url) => {
    expect(parseJoinUrl(url)).toBeNull()
  })
})
