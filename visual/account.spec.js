import { expect, test } from '@playwright/test'
import { mockBoard, viewer, company } from './fixtures.js'
import { shot, transition } from './capture.js'

const ok = route => route.fulfill({ json: {} })
const unauthorized = route => route.fulfill({ status: 401, json: { title: 'Войдите в аккаунт' } })
const second = { ...company, id: 'second', name: 'Семья', isOrganizer: false }
const managed = { ...company, isOrganizer: true }
const menu = async (page, label) => {
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('button', { name: label, exact: true }).click()
}

test('account code login error and success', async ({ page }, testInfo) => {
  let signedIn = false
  let attempts = 0
  await mockBoard(page, {
    '/api/auth-info': { codeLoginEnabled: true, codeLoginLength: 6, botUsername: 'darim_test' },
    '/api/me': route => signedIn ? route.fulfill({ json: { user: viewer, company, companies: [company] } }) : unauthorized(route),
    '/auth/code': route => { attempts++; if (attempts === 1) return route.fulfill({ status: 400, json: { detail: 'Неверный код' } }); signedIn = true; return ok(route) },
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Добро пожаловать в Дарим' })).toBeVisible()
  await page.getByLabel('Цифра 1 из 6').fill('123456')
  await shot(page, testInfo, 'login-code')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Неверный код')
  await shot(page, testInfo, 'login-error')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Доска желаний' })).toBeVisible()
  await shot(page, testInfo, 'login-success')
})

test('account demo login and logout', async ({ page }, testInfo) => {
  let signedIn = false
  await mockBoard(page, {
    '/api/auth-info': { demoEnabled: true },
    '/api/me': route => signedIn ? route.fulfill({ json: { user: viewer, company, companies: [company] } }) : unauthorized(route),
    '/auth/demo/0': route => { signedIn = true; return ok(route) },
    '/api/logout': route => { signedIn = false; return ok(route) },
  })
  await page.goto('/')
  await shot(page, testInfo, 'demo-accounts')
  await page.getByRole('button', { name: 'Юлия' }).click()
  await expect(page.getByRole('heading', { name: 'Доска желаний' })).toBeVisible()
  await menu(page, 'Мой профиль')
  await shot(page, testInfo, 'logout-profile', page.getByRole('dialog'))
  await page.getByRole('dialog').getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Добро пожаловать в Дарим' })).toBeVisible()
  await shot(page, testInfo, 'logout-complete')
})

test('account profile and Ohmywishes', async ({ page }, testInfo) => {
  let current = { ...viewer, contact: '@daritel' }
  let connected = true
  await mockBoard(page, {
    '/api/me': route => route.fulfill({ json: { user: current, company, companies: [company] } }),
    '/api/profile': route => { current = { ...current, ...route.request().postDataJSON() }; return ok(route) },
    '/api/ohmywishes': route => route.fulfill({ json: { enabled: true, connected, listTitle: 'Подарки' } }),
    '/api/ohmywishes/disconnect': route => { connected = false; return ok(route) },
  })
  await page.goto('/')
  await menu(page, 'Мой профиль')
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Список «Подарки»')).toBeVisible()
  await shot(page, testInfo, 'profile', dialog)
  await transition(page, testInfo, 'ohmywishes-confirm', () => dialog.getByRole('button', { name: 'Отключить', exact: true }).click(), dialog)
  await expect(dialog.getByText('Все импортированные желания, их настройки видимости и брони будут удалены из Darim.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await dialog.getByLabel('Имя', { exact: true }).fill('Даритель Новый')
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect(dialog).toHaveCount(0)
  await menu(page, 'Мой профиль')
  dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя', { exact: true })).toHaveValue('Даритель Новый')
  await shot(page, testInfo, 'profile-saved', dialog)
})

test('account notifications and company switch', async ({ page }, testInfo) => {
  await mockBoard(page, {
    '/api/me': { user: viewer, company: managed, companies: [managed, second] },
    '/api/notices': [{ id: 'notice', text: 'Подарок забронирован', created: '2026-12-12T10:30:00Z' }],
    '/api/wishlist-interest': [],
    '/api/notices/read': ok,
  })
  await page.goto('/')
  await page.getByLabel('Компания', { exact: true }).selectOption('second')
  await expect(page.getByLabel('Компания', { exact: true })).toHaveValue('second')
  await shot(page, testInfo, 'company-selected')
  await page.getByLabel('Компания', { exact: true }).selectOption('company')
  await menu(page, 'Уведомления')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Подарок забронирован')).toBeVisible()
  await shot(page, testInfo, 'notifications', dialog)
})

test('account company invite and join', async ({ page }, testInfo) => {
  await mockBoard(page, {
    '/api/me': { user: viewer, company: managed, companies: [managed] },
    '/api/company/invite': { token: 'test-token' },
    '/api/company/join': { companyId: 'company' },
  })
  await page.goto('/?invite=test-token')
  await expect(page.getByText('У вас есть приглашение в компанию.')).toBeVisible()
  await page.getByRole('button', { name: 'Принять приглашение' }).click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Ссылка или код приглашения')).toHaveValue('test-token')
  await shot(page, testInfo, 'join-company', dialog)
  await dialog.getByRole('button', { name: 'Вступить', exact: true }).click()
  await expect(page.getByText('У вас есть приглашение в компанию.')).toHaveCount(0)
  await menu(page, 'Управление компаниями')
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Друзья' })).toBeVisible()
  await shot(page, testInfo, 'manage-companies', dialog)
  await dialog.getByRole('button', { name: 'Создать приглашение' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Сколько человек могут вступить').selectOption('5')
  await shot(page, testInfo, 'invite-options', dialog)
  await dialog.getByRole('button', { name: 'Создать ссылку' }).click()
  await expect(page.getByRole('textbox', { name: 'Ссылка для приглашения' })).toHaveValue(/invite=test-token/)
  await shot(page, testInfo, 'invite-result', page.getByRole('dialog'))
})



test('account session error retry and Telegram link', async ({ page }, testInfo) => {
  let failed = true
  await mockBoard(page, {
    '/api/auth-info': { telegramConfigured: true },
    '/api/me': route => failed ? route.fulfill({ status: 500, json: { detail: 'Ошибка сессии' } }) : unauthorized(route),
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Ошибка сессии')
  await shot(page, testInfo, 'session-error')
  failed = false
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByRole('link', { name: 'Войти через Telegram' })).toHaveAttribute('href', '/auth/login')
  await shot(page, testInfo, 'telegram-login')
})

test('account login unavailable', async ({ page }, testInfo) => {
  await mockBoard(page, { '/api/me': unauthorized, '/api/auth-info': {} })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('Вход пока недоступен')
  await shot(page, testInfo, 'login-unavailable')
})

test('account guest notification and organizer deletion', async ({ page }, testInfo) => {
  let notified = false
  let exists = true
  await mockBoard(page, {
    '/api/me': route => route.fulfill({ json: { user: viewer, company: exists ? managed : null, companies: exists ? [managed] : [] } }),
    '/api/notices': [], '/api/notices/read': ok,
    '/api/wishlist-interest': route => route.fulfill({ json: [{ id: 'interest', title: 'Книга', notified }] }),
    '/api/wishlist-interest/interest/notify': route => { notified = true; return ok(route) },
    '/api/company/company': route => { exists = false; return ok(route) },
  })
  await page.goto('/')
  await menu(page, 'Уведомления')
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Гость хочет подарить/)).toBeVisible()
  await shot(page, testInfo, 'guest-interest', dialog)
  await dialog.getByRole('button', { name: 'Сообщить, что подарок уже выбран' }).click()
  await expect(dialog.getByRole('button', { name: 'Сообщение отправлено' })).toBeDisabled()
  await shot(page, testInfo, 'guest-notified', dialog)
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await menu(page, 'Управление компаниями')
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
  dialog = page.getByRole('dialog')
  await shot(page, testInfo, 'delete-company', dialog)
  await dialog.getByRole('button', { name: 'Удалить компанию' }).click()
  await expect(page.getByText('Общая доска появится после вступления в компанию по ссылке-приглашению.')).toBeVisible()
  await shot(page, testInfo, 'company-deleted')
})

test('account Ohmywishes link connection and disconnect', async ({ page }, testInfo) => {
  let connected = false
  await mockBoard(page, {
    '/api/ohmywishes': route => route.fulfill({ json: { webApiEnabled: true, webApiConnected: connected, connected, listTitle: connected ? 'Импорт' : null } }),
    '/api/ohmywishes/web-connect': route => { connected = true; return ok(route) },
    '/api/ohmywishes/disconnect': route => { connected = false; return ok(route) },
  })
  await page.goto('/')
  await menu(page, 'Мой профиль')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ссылка на ваш список Ohmywishes').fill('https://example.com/my-wishlist')
  await shot(page, testInfo, 'ohmywishes-link', dialog)
  await dialog.getByRole('button', { name: 'Подключить по ссылке' }).click()
  await expect(dialog.getByText('Список «Импорт»')).toBeVisible()
  await dialog.getByRole('button', { name: 'Отключить', exact: true }).click()
  await shot(page, testInfo, 'ohmywishes-disconnect', dialog)
  await dialog.getByRole('button', { name: 'Отключить и удалить' }).click()
  await expect(dialog.getByLabel('Ссылка на ваш список Ohmywishes')).toBeVisible()
  await shot(page, testInfo, 'ohmywishes-disconnected', dialog)
})

test('account Ohmywishes choose list', async ({ page }, testInfo) => {
  let selected = false
  await mockBoard(page, {
    '/api/ohmywishes': route => route.fulfill({ json: { enabled: true, connected: true, listTitle: selected ? 'Праздники' : null } }),
    '/api/ohmywishes/lists': [{ id: 'list', title: 'Праздники' }],
    '/api/ohmywishes/list': route => { selected = true; return ok(route) },
  })
  await page.goto('/')
  await menu(page, 'Мой профиль')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Выбрать список' }).click()
  await dialog.getByLabel('Список для импорта').selectOption('list')
  await shot(page, testInfo, 'ohmywishes-list', dialog)
  await dialog.getByRole('button', { name: 'Синхронизировать список' }).click()
  await expect(dialog.getByText('Список «Праздники»')).toBeVisible()
  await shot(page, testInfo, 'ohmywishes-selected', dialog)
})
