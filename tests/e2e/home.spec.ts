import { expect, test } from '@playwright/test'

test('página inicial carrega com identidade do produto', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Poker Manager')
  await expect(page.getByRole('heading', { level: 1, name: /Poker Manager/ })).toBeVisible()
})

test('página inicial não tem rolagem horizontal', async ({ page }) => {
  await page.goto('/')
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow).toBe(false)
})

test('rota inexistente mostra 404 e volta ao início', async ({ page }) => {
  await page.goto('/rota-que-nao-existe')
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect(page).toHaveURL('/')
})
