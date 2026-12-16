import { useEffect, useMemo, useState } from 'react'

import { AdminDeviceSession, type AdminSessionStatus } from './admin-session'
import { getOrCreateDeviceId } from './device-id'
import { createAdminDeviceTransport } from './transport'

/**
 * Liga o painel à sessão do dispositivo administrativo: registra ao abrir,
 * pulsa enquanto aberto e expõe o estado (online, somente leitura, offline…).
 */
export function useAdminDevice(tournamentId: string) {
  const deviceId = useMemo(() => getOrCreateDeviceId(window.localStorage), [])
  const transport = useMemo(
    () => createAdminDeviceTransport(tournamentId, deviceId),
    [tournamentId, deviceId],
  )
  const session = useMemo(() => new AdminDeviceSession(transport), [transport])
  const [status, setStatus] = useState<AdminSessionStatus>(session.status)

  useEffect(() => {
    const unsubscribe = session.subscribe(setStatus)
    void session.start()
    return () => {
      unsubscribe()
      session.stop()
    }
  }, [session])

  /** Este dispositivo pode registrar ações agora. */
  const canAct = status.kind === 'online' || status.kind === 'reconnecting'

  const takeControl = async (reason: string) => {
    await transport.transfer(reason)
    session.stop()
    await session.start()
  }

  return { deviceId, status, canAct, takeControl }
}
