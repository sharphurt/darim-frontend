import { expect, test } from '@playwright/test'
import { mockBoard, gifts } from './fixtures.js'
import { shot, transition } from './capture.js'

test('navigation table sorting and filters', async ({ page }, testInfo) => {
  await mockBoard(page)
  await page.goto('/')
  await expect(page.getByRole('table')).toBeVisible()
  await page.getByRole('button', { name: 'Цена: сортировать по возрастанию' }).click()
  await expect(page.getByRole('columnheader', { name: /Цена/ })).toHaveAttribute('aria-sort', 'ascending')
  await shot(page, testInfo, 'sorted')
  await page.getByRole('group', { name: 'Участники' }).getByRole('button', { name: 'Аля' }).click()
  await expect(page.getByRole('button', { name: 'Наушники' })).toHaveCount(0)
  await page.getByLabel('Бюджет до, ₽').fill('1500')
  await expect(page.getByRole('button', { name: 'Книга' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Компьютерная мышь' })).toHaveCount(0)
  await shot(page, testInfo, 'filters')
  await page.getByLabel('Бюджет до, ₽').fill('1')
  await expect(page.getByText('Нет желаний в этом бюджете')).toBeVisible()
  await shot(page, testInfo, 'empty-budget')
})

test('navigation cards and variant navigation', async ({ page }, testInfo) => {
  await mockBoard(page, {}, 'cards')
  await page.goto('/')
  const card = page.getByRole('button', { name: 'Подробнее: Компьютерная мышь' })
  await expect(card).toBeVisible()
  await shot(page, testInfo, 'cards')
  // Карточка непрерывно покачивается, из-за этого обычный click ждёт неподвижности.
  await transition(page, testInfo, 'open-card', () => card.click({ force: true }))
  if (testInfo.project.name === 'mobile') {
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('radio', { name: /Logitech Pebble/ })).toBeChecked()
    await dialog.getByRole('radio', { name: /Keychron/ }).check()
    await shot(page, testInfo, 'card-variants-mobile', dialog)
  } else {
    await expect(page.getByRole('button', { name: 'Показать лицевую сторону: Компьютерная мышь' })).toBeVisible()
    await page.getByRole('button', { name: 'Следующий вариант' }).click({ force: true })
    await expect(page.getByText('2 из 3')).toBeVisible()
    await shot(page, testInfo, 'card-variants')
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('button', { name: 'Таблица', exact: true }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await shot(page, testInfo, 'table-mode')
  await page.reload()
  await expect(page.getByRole('table')).toBeVisible()
  await shot(page, testInfo, 'table-after-reload')
})

test('navigation loading error and retry', async ({ page }, testInfo) => {
  let fail = true
  await mockBoard(page, { '/api/gifts': route => fail ? route.fulfill({ status: 500, json: { detail: 'Ошибка загрузки желаний' } }) : route.fulfill({ json: gifts }) })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Ошибка загрузки желаний')
  await shot(page, testInfo, 'load-error')
  fail = false
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await shot(page, testInfo, 'load-retry')
})

test('navigation notification link', async ({ page }, testInfo) => {
  const id = 'aaaa1111-1111-4111-8111-111111111111'
  await mockBoard(page, { '/api/gifts': [{ ...gifts[0], id }] }, 'cards')
  await page.goto('/?open=gift&id=' + id)
  await expect(page.getByRole('button', { name: 'Подробнее: Компьютерная мышь' })).toBeVisible()
  await expect(page).not.toHaveURL(/open=gift/)
  await shot(page, testInfo, 'notification-link')
})

test('navigation Telegram mini app back button and safe area', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    let callback
    window.__backState = { shown: false, press: () => callback?.() }
    window.Telegram = { WebApp: {
      initData: 'visual-demo', safeAreaInset: { top: 12, bottom: 8 }, contentSafeAreaInset: { top: 4 },
      ready() {}, expand() {}, onEvent() {}, offEvent() {},
      BackButton: { show() { window.__backState.shown = true }, hide() { window.__backState.shown = false },
        onClick(fn) { callback = fn }, offClick() { callback = null } },
    } }
  })
  await mockBoard(page, { '/auth/mini': { token: 'visual-token' } })
  await page.goto('/')
  await page.getByRole('button', { name: 'Компьютерная мышь' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.__backState.shown)).toBe(true)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--darim-safe-top').trim())).toBe('16px')
  await shot(page, testInfo, 'mini-dialog', page.getByRole('dialog'))
  await page.evaluate(() => window.__backState.press())
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await shot(page, testInfo, 'mini-back')
})

test('navigation ordinary card', async ({ page }, testInfo) => {
  await mockBoard(page, {}, 'cards')
  await page.goto('/')
  const card = page.getByRole('button', { name: 'Подробнее: Книга' })
  await expect(card).toBeVisible()
  // Декоративное покачивание не даёт дождаться неподвижности кнопки.
  await transition(page, testInfo, 'ordinary-card', () => card.click({ force: true }))
  if (testInfo.project.name === 'mobile') {
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Книга' })).toBeVisible()
    await shot(page, testInfo, 'ordinary-details', dialog)
    await dialog.getByRole('button', { name: 'Закрыть' }).click()
    await expect(dialog).toHaveCount(0)
  } else {
    const back = page.getByRole('button', { name: 'Показать лицевую сторону: Книга' })
    await expect(back).toBeVisible()
    await shot(page, testInfo, 'ordinary-details')
    await back.click({ force: true })
    await expect(card).toBeVisible()
  }
})

test('navigation artwork upload and delete', async ({ page }, testInfo) => {
  let uploads = 0
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  await mockBoard(page, {
    '/api/card-artwork': { canManage: true, images: [] },
    '/api/card-artwork/dark': route => { uploads++; return route.fulfill({ json: { id: 'visual-image', category: 'dark' } }) },
    '/api/card-artwork/visual-image': route => route.fulfill({ json: {} }),
    '/api/card-artwork/visual-image.png': route => route.fulfill({ contentType: 'image/png', body: png }),
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('button', { name: 'Фоны и узоры' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Фоны и узоры' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Загрузить' }).click()
  expect(await dialog.locator('input[type=file]').evaluate(el => el.validity.valueMissing)).toBe(true)
  expect(uploads).toBe(0)
  await shot(page, testInfo, 'artwork-required', dialog)
  await dialog.locator('input[type=file]').setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png })
  await dialog.getByRole('button', { name: 'Загрузить' }).click()
  await expect(dialog.getByText('Изображение добавлено.')).toBeVisible()
  await expect.poll(() => dialog.locator('.card-artwork-list img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  await shot(page, testInfo, 'artwork-added', dialog)
  await dialog.getByRole('button', { name: 'Удалить изображение 1' }).click()
  await expect(dialog.getByText('Изображение удалено.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Удалить изображение 1' })).toHaveCount(0)
  await shot(page, testInfo, 'artwork-deleted', dialog)
})
