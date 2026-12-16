import { describe, expect, it, vi } from 'vitest'

import type { FunctionCallResult } from '@/lib/supabase'

import { createEntryTransport, EntryError } from './transport'

const TOURNAMENT = '11111111-1111-4111-8111-111111111111'
const DEVICE = 'dispositivo-teste-0000000001'
const PLAYER = '33333333-3333-4333-8333-333333333333'
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde'

function respond(result: FunctionCallResult) {
  return vi.fn(() => Promise.resolve(result))
}

describe('createEntryTransport', () => {
  it('libera vínculo enviando confirmação explícita, motivo e dispositivo', async () => {
    const call = respond({ ok: true, data: { status: 'released' } })
    await createEntryTransport(TOURNAMENT, DEVICE, call).releasePlayer(
      PLAYER,
      'Celular descarregou',
    )
    expect(call).toHaveBeenCalledWith('manage-entry', {
      tournamentId: TOURNAMENT,
      deviceId: DEVICE,
      operation: 'release_player',
      playerId: PLAYER,
      reason: 'Celular descarregou',
      confirm: true,
    })
  })

  it('gera novo QR e devolve o token', async () => {
    const call = respond({ ok: true, data: { joinToken: TOKEN } })
    const token = await createEntryTransport(TOURNAMENT, DEVICE, call).rotateJoinToken()
    expect(token).toBe(TOKEN)
    expect(call).toHaveBeenCalledWith('manage-entry', {
      tournamentId: TOURNAMENT,
      deviceId: DEVICE,
      operation: 'rotate_join_token',
      confirm: true,
    })
  })

  it('erros do servidor viram EntryError com o código', async () => {
    const call = respond({
      ok: false,
      status: 409,
      code: 'PLAYER_NOT_CLAIMED',
      message: 'Este participante não está vinculado a nenhum aparelho.',
    })
    const transport = createEntryTransport(TOURNAMENT, DEVICE, call)
    const error = await transport.releasePlayer(PLAYER, 'motivo').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(EntryError)
    expect((error as EntryError).code).toBe('PLAYER_NOT_CLAIMED')
  })

  it('resposta sem token válido é rejeitada', async () => {
    const call = respond({ ok: true, data: { joinToken: 'curto' } })
    await expect(createEntryTransport(TOURNAMENT, DEVICE, call).rotateJoinToken()).rejects.toThrow(
      EntryError,
    )
  })
})
