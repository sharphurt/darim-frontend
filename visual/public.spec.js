import { expect, test } from '@playwright/test'
import { mockBoard, gifts } from './fixtures.js'
import { shot } from './capture.js'

const wishlist = { ownerName: 'Аля', gifts: [gifts[0], { ...gifts[1], guestReservationEnabled: false }] }

test('public anonymous list hides reservations', async ({ page }, info) => {
  await mockBoard(page, {
    '/api/public/wishlist': wishlist,
    '/api/me': async route => route.fulfill({ status: 401, json: { message: 'Нужен вход' } }),
  })
  await page.goto('/share#demo')
  await expect(page.getByRole('heading', { name: 'Желания · Аля' })).toBeVisible()
  await expect(page.getByText('Войдите, чтобы отправить заявку на подарок.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Подарить|Хочу подарить/ })).toHaveCount(0)
  await expect(page.getByText(/забронировано/i)).toHaveCount(0)
  await shot(page, info, 'public-anonymous')
})

test('public unavailable link offers retry', async ({ page }, info) => {
  let attempts = 0
  await mockBoard(page, {
    '/api/public/wishlist': async route => ++attempts === 1
      ? route.fulfill({ status: 404, json: { message: 'Недоступно' } })
      : route.fulfill({ json: wishlist }),
    '/api/me': async route => route.fulfill({ status: 401, json: {} }),
  })
  await page.goto('/share#demo')
  await expect(page.getByRole('alert')).toContainText('Список недоступен')
  await shot(page, info, 'public-unavailable')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByRole('heading', { name: 'Желания · Аля' })).toBeVisible()
  await shot(page, info, 'public-retry')
})

test('public guest requests, withdraws, and sees confirmed variant', async ({ page }, info) => {
  let request = null
  let submitted
  await mockBoard(page, {
    '/api/public/wishlist': wishlist,
    '/api/wishlist-requests': async route => route.fulfill({ json: request ? [request] : [] }),
    '/api/wishlist-links/gifts/mouse/request': async route => {
      submitted = route.request().postDataJSON()
      request = { id: 'request', giftId: 'mouse', confirmed: false, selectedVariant: gifts[0].variants[0] }
      return route.fulfill({ json: {} })
    },
    '/api/wishlist-requests/request': async route => { request = null; return route.fulfill({ json: {} }) },
  })
  await page.goto('/share#demo')
  await expect(page.getByRole('heading', { name: 'Желания · Аля' })).toBeVisible()
  const card = page.locator('.public-wishlist__gift').filter({ has: page.getByRole('heading', { name: 'Компьютерная мышь' }) })
  await expect(card.getByText(/Доступность подарка скрыта/)).toBeVisible()
  await shot(page, info, 'public-guest-variant', card)
  await card.getByRole('button', { name: 'Подарить этот вариант' }).click()
  await expect(card.getByText('Заявка ожидает решения')).toBeVisible()
  expect(submitted.variantId).toBe(gifts[0].variants[0].id)
  await shot(page, info, 'public-requested', card)
  await card.getByRole('button', { name: 'Отменить заявку' }).click()
  await expect(card.getByRole('button', { name: 'Подарить этот вариант' })).toBeVisible()
  await shot(page, info, 'public-withdrawn', card)
  request = { id: 'request', giftId: 'mouse', confirmed: true, selectedVariant: gifts[0].variants[0] }
  await page.reload()
  await expect(card.getByText('Бронь подтверждена')).toBeVisible()
  await expect(card.getByRole('link', { name: 'Открыть в «Я дарю»' })).toBeVisible()
  await shot(page, info, 'public-confirmed', card)
})
