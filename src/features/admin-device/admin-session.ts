/**
 * Sessão do dispositivo administrativo (CLAUDE.md 5.8), sem React:
 * registra o dispositivo, envia pulsação a cada 5 s e decide quando este
 * dispositivo pode assumir a autoridade offline (15 s sem pulsação aceita,
 * depois que o servidor já parou de aceitar ações dos jogadores aos 10 s).
 *
 * Estados:
 *   registering → online | read-only | unregistered
 *   online ⇄ reconnecting → offline-authority → online
 *   qualquer estado ativo → revoked (outro dispositivo assumiu)
 * Sem registro confirmado pelo servidor nunca há autoridade offline.
 */

export const HEARTBEAT_INTERVAL_MS = 5_000
export const OFFLINE_AUTHORITY_AFTER_MS = 15_000

export interface AdminDeviceTransport {
  register(): Promise<'authorized' | 'read_only'>
  /** Lança exceção em falha de rede/servidor. */
  heartbeat(): Promise<'ok' | 'read_only' | 'not_registered'>
}

export type AdminSessionStatus =
  | { kind: 'idle' }
  | { kind: 'registering' }
  /** Servidor inalcançável antes do registro: tentando de novo. */
  | { kind: 'unregistered' }
  /** Outro dispositivo controla a mesa: este só lê. */
  | { kind: 'read-only' }
  | { kind: 'online'; lastHeartbeatAt: number }
  /** Pulsação falhando há menos de 15 s. */
  | { kind: 'reconnecting'; lastHeartbeatAt: number }
  /** 15 s ou mais sem pulsação aceita: este dispositivo registra offline. */
  | { kind: 'offline-authority'; lastHeartbeatAt: number }
  /** O controle foi transferido para outro dispositivo. */
  | { kind: 'revoked' }

type Listener = (status: AdminSessionStatus) => void

export class AdminDeviceSession {
  readonly #transport: AdminDeviceTransport
  readonly #listeners = new Set<Listener>()
  #status: AdminSessionStatus = { kind: 'idle' }
  #timer: ReturnType<typeof setInterval> | null = null
  #inFlight = false
  #stopped = false
  #lastOk = 0

  constructor(transport: AdminDeviceTransport) {
    this.#transport = transport
  }

  get status(): AdminSessionStatus {
    return this.#status
  }

  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  async start(): Promise<void> {
    this.#stopped = false
    this.#set({ kind: 'registering' })
    await this.#register()
    // stop() pode ter sido chamado durante o await acima.
    if (this.#isActive() && this.#status.kind !== 'read-only' && this.#timer === null) {
      this.#timer = setInterval(() => {
        void this.#tick()
      }, HEARTBEAT_INTERVAL_MS)
    }
  }

  #isActive(): boolean {
    return !this.#stopped
  }

  stop(): void {
    this.#stopped = true
    this.#clearTimer()
  }

  async #register(): Promise<void> {
    try {
      const result = await this.#transport.register()
      if (this.#stopped) return
      if (result === 'authorized') {
        this.#lastOk = Date.now()
        this.#set({ kind: 'online', lastHeartbeatAt: this.#lastOk })
      } else {
        this.#set({ kind: 'read-only' })
        this.#clearTimer()
      }
    } catch {
      if (!this.#stopped) this.#set({ kind: 'unregistered' })
    }
  }

  async #tick(): Promise<void> {
    if (this.#inFlight && this.#status.kind !== 'unregistered') {
      // Requisição anterior travada: o tempo continua contando.
      this.#evaluateElapsed(false)
      return
    }
    if (this.#inFlight) return

    if (this.#status.kind === 'unregistered') {
      this.#inFlight = true
      try {
        await this.#register()
      } finally {
        this.#inFlight = false
      }
      return
    }

    const kind = this.#status.kind
    if (kind !== 'online' && kind !== 'reconnecting' && kind !== 'offline-authority') return

    this.#evaluateElapsed(false)
    this.#inFlight = true
    try {
      const result = await this.#transport.heartbeat()
      if (this.#stopped) return
      if (result === 'ok') {
        this.#lastOk = Date.now()
        this.#set({ kind: 'online', lastHeartbeatAt: this.#lastOk })
      } else {
        this.#set({ kind: 'revoked' })
        this.#clearTimer()
      }
    } catch {
      if (!this.#stopped) this.#evaluateElapsed(true)
    } finally {
      this.#inFlight = false
    }
  }

  #evaluateElapsed(afterFailure: boolean): void {
    const elapsed = Date.now() - this.#lastOk
    if (elapsed >= OFFLINE_AUTHORITY_AFTER_MS) {
      if (this.#status.kind !== 'offline-authority') {
        this.#set({ kind: 'offline-authority', lastHeartbeatAt: this.#lastOk })
      }
    } else if (afterFailure) {
      this.#set({ kind: 'reconnecting', lastHeartbeatAt: this.#lastOk })
    }
  }

  #set(status: AdminSessionStatus): void {
    this.#status = status
    for (const listener of this.#listeners) listener(status)
  }

  #clearTimer(): void {
    if (this.#timer !== null) {
      clearInterval(this.#timer)
      this.#timer = null
    }
  }
}
