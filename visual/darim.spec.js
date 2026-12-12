import { expect, test } from '@playwright/test'
import { mockBoard } from './fixtures.js'
import { shot, transition } from './capture.js'

test.beforeEach(async ({ page }) => {
  await mockBoard(page)
  await page.goto('/')
  await expect(page.getByRole('table')).toBeVisible()
})

test('board', async ({ page }, testInfo) => {
  await shot(page, testInfo, 'board')
  await expect(page.getByRole('button', { name: 'Наушники' })).toBeVisible()
  await page.waitForTimeout(350)
  await page.getByRole('button', { name: 'Только свободные желания' }).click()
  await expect(page.getByRole('button', { name: 'Только свободные желания' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Наушники' })).toHaveCount(0)
  await shot(page, testInfo, 'board-filtered')
  await page.waitForTimeout(400)
})

test('variants', async ({ page }, testInfo) => {
  await page.getByRole('button', { name: 'Компьютерная мышь' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Компьютерная мышь' })).toBeVisible()
  await page.waitForTimeout(350)
  await shot(page, testInfo, 'variants-open', dialog)
  await page.waitForTimeout(350)

  const keychron = dialog.getByRole('radio', { name: /Keychron M3 Mini/ })
  await transition(page, testInfo, 'variant-expand', async () => { await keychron.check() }, dialog)
  await expect(keychron).toBeChecked()
  await expect(dialog.getByText(/Лёгкая мышь/)).toBeVisible()
  await expect(dialog.getByRole('link', { name: /Где купить: Keychron/ })).toHaveAttribute('href', 'https://example.com/keychron')

  // Обычное переключение оставляет реальную анимацию в видеозаписи.
  await dialog.getByRole('radio', { name: /Logitech MX Master 3S/ }).check()
  await expect(dialog.getByText(/Беспроводная модель/)).toBeVisible()
  await page.waitForTimeout(350)
  await shot(page, testInfo, 'variant-selected', dialog)
  await dialog.getByRole('button', { name: 'Подарить этот вариант' }).click()
  await expect(page.getByRole('dialog').getByText('Logitech MX Master 3S')).toBeVisible()
  await page.waitForTimeout(350)
  await shot(page, testInfo, 'variant-confirmation', page.getByRole('dialog'))
  await page.waitForTimeout(400)
})
