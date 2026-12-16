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

test('título da aba acompanha a rota', async ({ page }) => {
  await page.goto('/rota-que-nao-existe')
  await expect(page).toHaveTitle('Página não encontrada · Poker Manager')
  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect(page).toHaveTitle('Poker Manager')
})

test('navegação interna move o foco para o conteúdo principal', async ({ page }) => {
  await page.goto('/rota-que-nao-existe')
  // Carga inicial: o foco não é roubado.
  await expect(page.locator('main')).not.toBeFocused()
  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect(page.locator('main')).toBeFocused()
})

test('nenhum texto visível abaixo de 14px', async ({ page }) => {
  await page.goto('/')
  const tooSmall = await page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((el) => el.childNodes.length > 0 && el.textContent.trim())
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .map((el) => ({
        text: el.textContent.trim(),
        size: parseFloat(getComputedStyle(el).fontSize),
      }))
      .filter((item) => item.size < 14),
  )
  expect(tooSmall).toEqual([])
})

test('indicador de foco aparece imediatamente na cor do tema', async ({ page }) => {
  await page.goto('/rota-que-nao-existe')
  await page.keyboard.press('Tab')
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement ?? document.body)
    return { color: style.outlineColor, width: style.outlineWidth }
  })
  // --color-focus-ring (#4ade80), sem transição a partir de outra cor.
  expect(outline).toEqual({ color: 'rgb(74, 222, 128)', width: '2px' })
})
