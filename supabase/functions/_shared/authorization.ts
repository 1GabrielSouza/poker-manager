/**
 * Regras de autorização compartilhadas pelas Edge Functions (CLAUDE.md 5.8).
 */
import type { AuthUser, Backend, StoredTournament } from './backend.ts'
import { fail, type HandlerResult } from './http.ts'
import { sha256Hex, timingSafeEqual } from './tokens.ts'

export function isTournamentOrganizer(user: AuthUser, tournament: StoredTournament): boolean {
  return !user.isAnonymous && user.id === tournament.organizerId
}

/**
 * Operações do organizador só são aceitas do dispositivo administrativo
 * autorizado; os demais aparelhos da mesma conta são somente leitura.
 * Retorna `null` quando autorizado, ou a resposta de erro.
 */
export async function requireAuthorizedDevice(
  backend: Backend,
  tournamentId: string,
  deviceId: string | null,
): Promise<HandlerResult | null> {
  const device = await backend.getAdminDevice(tournamentId)
  if (!device) {
    return fail(
      409,
      'ADMIN_DEVICE_NOT_REGISTERED',
      'Abra o painel do torneio neste dispositivo para registrá-lo antes de agir.',
    )
  }
  const sameDevice =
    deviceId !== null && timingSafeEqual(device.deviceIdHash, await sha256Hex(deviceId))
  if (!sameDevice) {
    return fail(
      403,
      'READ_ONLY_DEVICE',
      'Este dispositivo é somente leitura. Transfira o controle da mesa para agir por aqui.',
    )
  }
  return null
}
