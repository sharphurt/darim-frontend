import { expect, test } from '@playwright/test'
import { mockBoard, owner, friend, viewer } from './fixtures.js'
import { shot, transition } from './capture.js'

const base = { id: 'series', owner, details: { title: 'Серия книг', comment: 'Дарите по порядку', price: 6000 }, participation: { mode: 'free' } }
const splitState = { mode: 'split', isMine: true, isCoordinator: true, coordinatorId: viewer.id, taken: 2, slots: 3, open: true, participants: [viewer, friend] }
const dialog = page => page.getByRole('dialog')
const click = (page, name) => dialog(page).getByRole('button', { name, exact: true }).click()
async function start(page, overrides, url = '/') {
  await mockBoard(page, overrides)
  await page.goto(url)
  await expect(page.getByRole('table')).toBeVisible()
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await expect(dialog(page)).toBeVisible()
}
function givingMock(initial) {
  let gift = structuredClone(initial)
  const actions = []
  return {
    actions,
    overrides: {
      '/api/gifts': async route => route.fulfill({ json: [gift] }),
      '/api/gifts/giving': async route => route.fulfill({ json: gift.participation?.mode === 'free' ? [] : [gift] }),
      '/api/gifts/series/actions': async route => {
        const body = route.request().postDataJSON()
        actions.push(body.action)
        if (body.action === 'reserve') {
          gift.participation = { mode: 'solo', isMine: true, isCoordinator: true }
          if (gift.unlimited) gift.ownUnlimitedBooking = { title: body.bookingTitle, delivered: false }
        }
        if (body.action === 'cancel') { gift.participation = { mode: 'free' }; gift.ownUnlimitedBooking = null }
        if (body.action === 'name-booking') gift.ownUnlimitedBooking.title = body.bookingTitle
        if (body.action === 'mark-delivered') gift.ownUnlimitedBooking.delivered = true
        if (body.action === 'undo-delivery') gift.ownUnlimitedBooking.delivered = false
        if (body.action === 'split' || body.action === 'join') gift.participation = structuredClone(splitState)
        if (body.action === 'close-split') gift.participation.open = false
        if (body.action === 'buy') gift.participation.bought = true
        if (body.action === 'transfer') gift.participation.isCoordinator = false
        if (body.action === 'leave') gift.participation = { mode: 'free' }
        await route.fulfill({ json: gift })
      },
    },
  }
}

test('giving ordinary reserve and cancel', async ({ page }, info) => {
  const mock = givingMock(base)
  await start(page, mock.overrides)
  await transition(page, info, 'ordinary-reserve', () => click(page, 'Хочу подарить!'), dialog(page))
  await expect(dialog(page).getByRole('heading', { name: 'Забронировать подарок' })).toBeVisible()
  await click(page, 'Забронировать')
  await expect.poll(() => mock.actions).toContain('reserve')
  await page.getByRole('button', { name: 'Я дарю', exact: true }).click()
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await click(page, 'Снять бронь')
  await shot(page, info, 'ordinary-cancel-confirm', dialog(page))
  await click(page, 'Снять бронь')
  await expect.poll(() => mock.actions).toContain('cancel')
})

test('giving unlimited named list and failure retry', async ({ page }, info) => {
  const gift = { ...base, unlimited: true, unlimitedBookings: { activeCount: 1, named: [{ title: 'Книга 1', delivered: true }] } }
  const mock = givingMock(gift)
  let fail = false
  mock.overrides['/api/gifts'] = async route => {
    if (fail) { return route.fulfill({ status: 500, json: { title: 'Ошибка' } }) }
    return route.fulfill({ json: [gift] })
  }
  await start(page, mock.overrides)
  fail = true
  await click(page, 'Хочу подарить!')
  await expect(dialog(page).getByRole('alert')).toContainText('Не удалось загрузить брони')
  await shot(page, info, 'unlimited-load-error', dialog(page))
  fail = false
  await click(page, 'Повторить попытку')
  await expect(dialog(page).getByText('Книга 1')).toBeVisible()
  await expect(dialog(page).getByText('Подарено')).toBeVisible()
  await dialog(page).getByLabel('Что вы хотите подарить?').fill('Книга 2')
  await shot(page, info, 'unlimited-named-list', dialog(page))
  await click(page, 'Забронировать')
  await expect.poll(() => mock.actions).toContain('reserve')
})

test('giving unlimited rename cancel restore and deliver', async ({ page }, info) => {
  const gift = { ...base, unlimited: true, participation: { mode: 'solo', isMine: true, isCoordinator: true }, ownUnlimitedBooking: { title: 'Книга 1', delivered: false } }
  const mock = givingMock(gift)
  await start(page, mock.overrides, '/?tab=giving')
  await click(page, 'Изменить название')
  await dialog(page).getByLabel('Ваша бронь').fill('Книга 2')
  await shot(page, info, 'unlimited-rename', dialog(page))
  await click(page, 'Сохранить')
  await expect(dialog(page).getByText('Книга 2')).toBeVisible()
  await click(page, 'Снять бронь')
  await expect(dialog(page).getByText('Бронь снята')).toBeVisible()
  await shot(page, info, 'unlimited-cancelled', dialog(page))
  await click(page, 'Вернуть бронь')
  await expect(dialog(page).getByText('Забронировано вами')).toBeVisible()
  await click(page, 'Отметить подаренным')
  await expect(dialog(page).getByText('Подарок отмечен подаренным')).toBeVisible()
  await shot(page, info, 'unlimited-delivered', dialog(page))
  await click(page, 'Вернуть в забронированные')
  await expect(dialog(page).getByText('Забронировано вами')).toBeVisible()
  await click(page, 'Изменить название')
  await dialog(page).getByLabel('Ваша бронь').clear()
  await click(page, 'Сохранить')
  await expect(dialog(page).getByRole('button', { name: 'Указать, что дарю' })).toBeVisible()
  await shot(page, info, 'unlimited-name-cleared', dialog(page))
  await expect.poll(() => mock.actions).toEqual(['name-booking', 'cancel', 'reserve', 'mark-delivered', 'undo-delivery', 'name-booking'])
})

test('giving create split and show shares', async ({ page }, info) => {
  const mock = givingMock(base)
  await start(page, mock.overrides)
  await click(page, 'Распилить')
  await shot(page, info, 'split-create', dialog(page))
  await click(page, 'Распилить и занять долю')
  await expect(dialog(page).getByText('≈ 3 000 ₽ с человека')).toBeVisible()
  await expect(dialog(page).getByRole('list', { name: 'Участники распила' })).toBeVisible()
  await shot(page, info, 'split-shares', dialog(page))
})

test('giving join split', async ({ page }, info) => {
  const mock = givingMock({ ...base, participation: { ...splitState, isMine: false, isCoordinator: false, participants: [friend] } })
  await start(page, mock.overrides)
  await click(page, 'Присоединиться!')
  await expect(dialog(page).getByRole('heading', { name: 'Участники распила' })).toBeVisible()
  await shot(page, info, 'split-joined', dialog(page))
  await expect.poll(() => mock.actions).toContain('join')
})

test('giving split management close and purchase', async ({ page }, info) => {
  const mock = givingMock({ ...base, participation: splitState })
  await start(page, mock.overrides, '/?tab=giving')
  await click(page, 'Участники и детали')
  await click(page, 'Завершить сбор')
  await shot(page, info, 'split-close-confirm', dialog(page))
  await click(page, 'Завершить сбор участников')
  await expect.poll(() => mock.actions).toContain('close-split')
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await click(page, 'Участники и детали')
  await click(page, 'Отметить купленным')
  await shot(page, info, 'split-buy-confirm', dialog(page))
  await click(page, 'Отметить купленным')
  await expect.poll(() => mock.actions).toContain('buy')
})

test('giving split transfer and leave', async ({ page }, info) => {
  const mock = givingMock({ ...base, participation: splitState })
  await start(page, mock.overrides, '/?tab=giving')
  await click(page, 'Участники и детали')
  await click(page, 'Передать координацию')
  await expect(dialog(page).getByLabel('Новый координатор')).toHaveValue(friend.id)
  await shot(page, info, 'split-transfer', dialog(page))
  await click(page, 'Передать координацию')
  await expect.poll(() => mock.actions).toContain('transfer')
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await click(page, 'Участники и детали')
  await click(page, 'Выйти из распила')
  await shot(page, info, 'split-leave', dialog(page))
  await click(page, 'Выйти из распила')
  await expect.poll(() => mock.actions).toContain('leave')
})

test('giving archived gift', async ({ page }, info) => {
  const gift = { ...base, archived: true, participation: { mode: 'solo', isMine: true } }
  await mockBoard(page, { '/api/gifts/giving': [gift] })
  await page.goto('/?tab=giving')
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('button', { name: 'Архив желаний', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Серия книг' })).toBeVisible()
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await shot(page, info, 'giving-archive', dialog(page))
})

test('giving selected variant back from split and conflict', async ({ page }, info) => {
  await mockBoard(page, {
    '/api/gifts/mouse/actions': async route => route.fulfill({ status: 409, json: { title: 'Вариант изменился' } }),
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Компьютерная мышь' }).click()
  await dialog(page).getByRole('radio', { name: /Logitech MX Master/ }).check()
  await click(page, 'Распилить этот вариант')
  await expect(dialog(page).getByText('Logitech MX Master 3S')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page).getByRole('radio', { name: /Logitech MX Master/ })).toBeChecked()
  await shot(page, info, 'variant-return', dialog(page))
  await click(page, 'Подарить этот вариант')
  await click(page, 'Подарить этот вариант')
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  await shot(page, info, 'variant-conflict', dialog(page))
})

test('giving old bought unlimited booking remains editable', async ({ page }, info) => {
  const mock = givingMock({ ...base, unlimited: true, participation: { mode: 'solo', isMine: true, isCoordinator: true, bought: true }, ownUnlimitedBooking: { title: null, delivered: false } })
  await start(page, mock.overrides, '/?tab=giving')
  await expect(dialog(page).getByRole('button', { name: 'Снять бронь' })).toHaveCount(0)
  await click(page, 'Указать, что дарю')
  await dialog(page).getByLabel('Ваша бронь').fill('Книга 1')
  await click(page, 'Сохранить')
  await click(page, 'Отметить подаренным')
  await expect(dialog(page).getByText('Подарок отмечен подаренным')).toBeVisible()
  await shot(page, info, 'old-bought-delivered', dialog(page))
})

test('giving empty title and duplicates', async ({ page }, info) => {
  const gift = { ...base, unlimited: true, unlimitedBookings: { activeCount: 3, named: [{ title: 'Книга 1', delivered: true }, { title: 'Книга 1', delivered: false }] } }
  const mock = givingMock(gift)
  await start(page, mock.overrides)
  await click(page, 'Хочу подарить!')
  await expect(dialog(page).getByText('Книга 1')).toHaveCount(2)
  await expect(dialog(page).getByText(/Забронировали 3/)).toBeVisible()
  await shot(page, info, 'duplicates-unnamed', dialog(page))
  const request = page.waitForRequest(request => request.url().includes('/api/gifts/series/actions'))
  await click(page, 'Забронировать')
  expect((await request).postDataJSON().bookingTitle).toBeNull()
})

test('giving two people hide split and zero count', async ({ page }, info) => {
  const company = { id: 'company', name: 'Друзья', members: [viewer, owner] }
  await mockBoard(page, { '/api/me': { user: viewer, company, companies: [company] }, '/api/gifts': [{ ...base, id: 'ordinary', details: { ...base.details, title: 'Обычный подарок' } }, { ...base, unlimited: true, unlimitedBookings: { activeCount: 0, named: [] } }] })
  await page.goto('/')
  await page.getByRole('button', { name: 'Обычный подарок' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Хочу подарить!' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Распилить' })).toHaveCount(0)
  await shot(page, info, 'two-people-ordinary', dialog(page))
  await page.keyboard.press('Escape')
  await expect(page.getByText(/Забронировали/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Серия книг' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Хочу подарить!' })).toBeVisible()
  await shot(page, info, 'two-people-zero-count', dialog(page))
})

test('giving variants keyboard and reduced motion', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockBoard(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Компьютерная мышь' }).click()
  const first = dialog(page).getByRole('radio', { name: /Logitech Pebble/ })
  await first.focus()
  await page.keyboard.press('ArrowDown')
  await expect(dialog(page).getByRole('radio', { name: /Keychron/ })).toBeChecked()
  await expect(dialog(page).getByRole('link', { name: /Где купить/ })).toHaveCount(1)
  await expect(dialog(page).getByRole('link', { name: /Keychron/ })).toBeVisible()
  expect(await dialog(page).locator('.variant-option__reveal').evaluateAll(nodes => nodes.flatMap(node => node.getAnimations().filter(animation => animation.playState === 'running')).length)).toBe(0)
  await shot(page, info, 'keyboard-reduced-motion', dialog(page))
})
