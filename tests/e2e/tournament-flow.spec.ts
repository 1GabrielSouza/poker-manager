/**
 * Fluxo completo de um torneio, em navegadores separados (organizador no
 * desktop, cada jogador no próprio "celular"), contra o Supabase falso com
 * as migrations, a RLS e as Edge Functions reais (tests/e2e/fake-supabase).
 */
import { devices, expect, test, type Browser, type Page } from '@playwright/test'

import { E2E_ORGANIZER } from './fake-supabase/accounts'

test.describe.configure({ mode: 'serial' })

// Fluxo multi-dispositivo: roda só no projeto desktop (ver playwright.config.ts);
// os celulares são contextos próprios com viewport de Pixel 7.

const TIMEOUT = { timeout: 20_000 }

async function phone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...devices['Pixel 7'] })
  return context.newPage()
}

async function loginOrganizer(page: Page) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(E2E_ORGANIZER.email)
  await page.getByLabel('Senha').fill(E2E_ORGANIZER.password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Meus torneios' })).toBeVisible(TIMEOUT)
}

function stackOf(page: Page) {
  return page.getByTestId('my-stack')
}

let organizer: Page
let ana: Page
let bruno: Page
let joinUrl: string
let panelUrl: string

test('organizador entra, cria o torneio e o dispositivo fica autorizado', async ({ browser }) => {
  organizer = await (await browser.newContext()).newPage()
  await loginOrganizer(organizer)

  await organizer.getByRole('link', { name: 'Novo torneio' }).click()
  await organizer.getByLabel('Nome', { exact: true }).fill('Torneio E2E')
  await organizer.getByRole('button', { name: 'Criar torneio' }).click()

  await expect(organizer.getByText('Este dispositivo controla a mesa.')).toBeVisible(TIMEOUT)
  await expect(organizer).toHaveTitle('Painel do torneio · Poker Manager')
  panelUrl = organizer.url()
})

test('organizador cadastra os jogadores e o QR mostra o link com token no fragmento', async () => {
  for (const name of ['Ana', 'Bruno']) {
    await organizer.getByLabel('Nome do jogador').fill(name)
    await organizer.getByRole('button', { name: 'Adicionar' }).click()
    await expect(organizer.getByRole('listitem').filter({ hasText: name })).toBeVisible(TIMEOUT)
  }
  await expect(organizer.getByRole('img', { name: 'QR Code de entrada no torneio' })).toBeVisible()
  joinUrl = (await organizer.getByTestId('join-url').textContent()) ?? ''
  expect(joinUrl).toMatch(/\/entrar\/[0-9a-f-]{36}#[A-Za-z0-9_-]{43}$/)
})

test('jogadores entram pelo link no próprio celular', async ({ browser }) => {
  ana = await phone(browser)
  bruno = await phone(browser)
  for (const [page, name] of [
    [ana, 'Ana'],
    [bruno, 'Bruno'],
  ] as const) {
    await page.goto(joinUrl)
    await page.getByRole('radio', { name }).check()
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible(TIMEOUT)
    await expect(stackOf(page)).toHaveText('10.000')
  }
  // O nome já usado aparece como conectado para um terceiro aparelho.
  const third = await phone(browser)
  await third.goto(joinUrl)
  await expect(third.getByRole('radio', { name: 'Ana' })).toBeDisabled(TIMEOUT)
  await third.context().close()
})

test('organizador inicia o torneio e a primeira mão', async () => {
  await organizer.getByRole('button', { name: 'Iniciar torneio' }).click()
  await organizer.getByRole('button', { name: 'Iniciar mão 1' }).click(TIMEOUT)
  await expect(organizer.getByText('Vez de')).toBeVisible(TIMEOUT)
})

test('jogadores agem pelo celular; a mesa atualiza em todos os aparelhos', async () => {
  // Heads-up: Ana (botão) posta o SB de 25 e age primeiro no pré-flop.
  await ana.getByRole('button', { name: 'Call 25' }).click(TIMEOUT)
  await expect(ana.getByText('Ação registrada.')).toBeVisible(TIMEOUT)
  await expect(stackOf(ana)).toHaveText('9.950', TIMEOUT)

  // Fora da vez, Ana não tem botões de ação.
  await expect(ana.getByRole('button', { name: /^(Check|Fold)$/ })).toHaveCount(0)

  await bruno.getByRole('button', { name: 'Check' }).click(TIMEOUT)
  // Flop: o BB (Bruno) age primeiro depois do pré-flop.
  await expect(bruno.getByText('Flop')).toBeVisible(TIMEOUT)
  await bruno.getByLabel(/Apostar/).fill('100')
  await bruno.getByRole('button', { name: 'Bet' }).click()
  await expect(stackOf(bruno)).toHaveText('9.850', TIMEOUT)

  await ana.getByRole('button', { name: 'Call 100' }).click(TIMEOUT)
  for (const street of ['Turn', 'River']) {
    await expect(bruno.getByText(street)).toBeVisible(TIMEOUT)
    await bruno.getByRole('button', { name: 'Check' }).click(TIMEOUT)
    await ana.getByRole('button', { name: 'Check' }).click(TIMEOUT)
  }
})

test('organizador confirma o vencedor no showdown e os stacks batem', async () => {
  await expect(organizer.getByText('Pote principal · 300')).toBeVisible(TIMEOUT)
  await organizer.getByRole('checkbox', { name: 'Ana' }).check()
  await organizer.getByRole('button', { name: 'Confirmar vencedores' }).click()

  await expect(stackOf(ana)).toHaveText('10.150', TIMEOUT)
  await expect(stackOf(bruno)).toHaveText('9.850', TIMEOUT)
  await expect(organizer.getByRole('button', { name: 'Iniciar mão 2' })).toBeVisible(TIMEOUT)
})

test('valor de aposta inválido é bloqueado antes de enviar', async () => {
  await organizer.getByRole('button', { name: 'Iniciar mão 2' }).click()
  // Mão 2: botão Bruno (SB) age primeiro.
  const input = bruno.getByLabel(/Aumentar para/)
  await input.fill('60')
  await expect(bruno.getByText('O mínimo é 100.')).toBeVisible(TIMEOUT)
  await expect(bruno.getByRole('button', { name: 'Raise' })).toBeDisabled()
  await input.fill('130')
  await expect(bruno.getByText('O valor deve ser múltiplo de 25.')).toBeVisible()
})

test('outro aparelho do organizador fica somente leitura até assumir o controle', async ({
  browser,
}) => {
  const tablet = await (await browser.newContext()).newPage()
  await loginOrganizer(tablet)
  await tablet.goto(panelUrl)
  await expect(
    tablet.getByText('Somente leitura: outro dispositivo controla esta mesa.'),
  ).toBeVisible(TIMEOUT)
  await expect(tablet.getByRole('button', { name: 'Pausar' })).toBeDisabled()

  await tablet.getByRole('button', { name: 'Assumir o controle aqui' }).click()
  const dialog = tablet.getByRole('dialog', { name: 'Assumir o controle da mesa?' })
  await dialog.getByLabel(/Motivo/).fill('Notebook sem bateria')
  await dialog.getByRole('button', { name: 'Assumir o controle', exact: true }).click()
  await expect(tablet.getByText('Este dispositivo controla a mesa.')).toBeVisible(TIMEOUT)
  await expect(tablet.getByRole('button', { name: 'Pausar' })).toBeEnabled()

  // O aparelho anterior percebe na próxima pulsação.
  await expect(organizer.getByText(/passou para outro dispositivo/)).toBeVisible(TIMEOUT)
  await expect(organizer.getByRole('button', { name: 'Pausar' })).toBeDisabled()
})

test('mesa do jogador no celular: sem rolagem horizontal', async () => {
  const overflow = await ana.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow).toBe(false)
})
