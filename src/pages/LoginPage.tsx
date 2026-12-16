import { useState, type SubmitEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import {
  isOrganizerSession,
  signInOrganizer,
  signUpOrganizer,
  useSession,
} from '@/features/auth/session'

function safeNext(value: string | null): string {
  // Só caminhos internos (evita redirecionamento aberto).
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/organizador'
}

export function LoginPage() {
  const { session, loading } = useSession()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const next = safeNext(params.get('next'))

  if (!loading && isOrganizerSession(session)) {
    return <Navigate to={next} replace />
  }

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPending(true)
    setError(null)
    setInfo(null)
    if (mode === 'signin') {
      setError(await signInOrganizer(email.trim(), password))
    } else {
      const result = await signUpOrganizer(email.trim(), password)
      setError(result.error)
      if (result.needsConfirmation) {
        setInfo('Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.')
        setMode('signin')
      }
    }
    setPending(false)
  }

  return (
    <PageShell title={mode === 'signin' ? 'Entrar' : 'Criar conta'}>
      <AppHeader />
      <div className="mx-auto w-full max-w-md">
        <Card>
          <h1 className="mb-1 text-2xl font-semibold">
            {mode === 'signin' ? 'Entrar como organizador' : 'Criar conta de organizador'}
          </h1>
          <p className="text-muted mb-4">Jogadores não precisam de conta: entram pelo QR Code.</p>
          <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
            <Field
              label="E-mail"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
              }}
            />
            <Field
              label="Senha"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength={8}
              required
              hint={mode === 'signup' ? 'Mínimo de 8 caracteres.' : undefined}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
              }}
            />
            {error && <Notice tone="error">{error}</Notice>}
            {info && <Notice tone="success">{info}</Notice>}
            <Button type="submit" disabled={pending}>
              {pending ? 'Aguarde…' : mode === 'signin' ? 'Entrar' : 'Criar conta'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setError(null)
              }}
            >
              {mode === 'signin' ? 'Ainda não tenho conta' : 'Já tenho conta'}
            </Button>
          </form>
        </Card>
      </div>
    </PageShell>
  )
}
