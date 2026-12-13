import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import { AppHeader } from '@/components/shared/AppHeader'
import { PageShell } from '@/components/shared/PageShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { RequireOrganizer } from '@/features/auth/RequireOrganizer'
import { saveJoinToken } from '@/features/entry/join-token-cache'
import { createTournament, type CreateTournamentInput } from '@/features/tournaments/api'
import { describeError } from '@/features/tournaments/errors'
import { DEFAULT_FORM, validateTournamentForm } from '@/features/tournaments/new-tournament-form'

function NewTournamentForm() {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<CreateTournamentInput>({ defaultValues: DEFAULT_FORM })
  const levels = useFieldArray({ control: form.control, name: 'levels' })
  const asNumber = { valueAsNumber: true } as const

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    const checked = validateTournamentForm(values)
    if (!checked.ok) {
      setError(checked.message)
      return
    }
    try {
      const { tournamentId, joinToken } = await createTournament({
        ...values,
        name: values.name.trim(),
      })
      // Cópia local para reexibir o QR neste dispositivo (o servidor só tem o hash).
      saveJoinToken(window.localStorage, tournamentId, joinToken)
      void navigate(`/organizador/torneios/${tournamentId}`)
    } catch (err) {
      setError(describeError(err))
    }
  })

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate>
      <Card title="Torneio">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Nome" className="sm:col-span-3" maxLength={80} {...form.register('name')} />
          <Field
            label="Stack inicial"
            type="number"
            inputMode="numeric"
            {...form.register('startingStack', asNumber)}
          />
          <Field
            label="Menor ficha"
            type="number"
            inputMode="numeric"
            hint="Apostas e blinds são múltiplos dela."
            {...form.register('chipUnit', asNumber)}
          />
        </div>
      </Card>

      <Card
        title="Estrutura de blinds"
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              const last = levels.fields.at(-1)
              levels.append({
                smallBlind: (last?.smallBlind ?? 25) * 2,
                bigBlind: (last?.bigBlind ?? 50) * 2,
                durationMinutes: last?.durationMinutes ?? 15,
              })
            }}
          >
            <Plus aria-hidden="true" className="size-5" />
            Nível
          </Button>
        }
      >
        <p className="text-muted mb-3 text-sm">
          O novo nível só vale a partir da mão seguinte. Após o último, o torneio segue nele.
        </p>
        <ol className="flex flex-col gap-3">
          {levels.fields.map((field, index) => (
            <li key={field.id} className="bg-surface-950 rounded-lg p-3">
              <fieldset className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[2rem_1fr_1fr_1fr_auto]">
                <legend className="sr-only">Nível {index + 1}</legend>
                <span
                  aria-hidden="true"
                  className="text-muted col-span-2 font-semibold tabular-nums sm:col-span-1 sm:self-center sm:text-right"
                >
                  {index + 1}
                </span>
                <Field
                  label="Small Blind"
                  type="number"
                  inputMode="numeric"
                  {...form.register(`levels.${index}.smallBlind`, asNumber)}
                />
                <Field
                  label="Big Blind"
                  type="number"
                  inputMode="numeric"
                  {...form.register(`levels.${index}.bigBlind`, asNumber)}
                />
                <Field
                  label="Minutos"
                  type="number"
                  inputMode="numeric"
                  {...form.register(`levels.${index}.durationMinutes`, asNumber)}
                />
                <Button
                  variant="ghost"
                  aria-label={`Remover nível ${String(index + 1)}`}
                  disabled={levels.fields.length === 1}
                  onClick={() => {
                    levels.remove(index)
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-5" />
                </Button>
              </fieldset>
            </li>
          ))}
        </ol>
      </Card>

      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? 'Criando…' : 'Criar torneio'}
      </Button>
    </form>
  )
}

export function NewTournamentPage() {
  return (
    <RequireOrganizer>
      {() => (
        <PageShell title="Novo torneio">
          <AppHeader />
          <h1 className="mb-4 text-2xl font-semibold">Novo torneio</h1>
          <NewTournamentForm />
        </PageShell>
      )}
    </RequireOrganizer>
  )
}
