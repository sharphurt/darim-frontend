import { expect, test } from '@playwright/test'
import { mockBoard, viewer, company } from './fixtures.js'
import { shot, transition } from './capture.js'

const fields = { title: 'Черновик книги', comment: '', url: '', price: '', companyIds: [company.id], variants: [], unlimited: false }
const makeDraft = (id, value = fields) => ({ id, version: 'v1', title: value.title, fields: value, updatedAt: '2026-12-12T12:00:00Z', photoUrl: null })
const ownGift = { id: 'own', owner: viewer, details: { title: 'Моё желание', comment: 'Первое описание', price: 1200 }, visibility: { allCompanies: false, companyIds: [company.id] }, participation: { mode: 'free' } }
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')

async function openCreate(page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Загадать желание' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  return page.getByRole('dialog')
}
async function showDrafts(dialog) {
  const toggle = dialog.getByRole('button', { name: /^Черновики/ })
  if (await toggle.isVisible()) await toggle.click()
  return dialog.getByRole('complementary', { name: 'Сохранённые черновики' })
}

test('owner creates a wish with a photo, variants and private visibility', async ({ page }, info) => {
  let draft
  let published = false
  await mockBoard(page, {
    '/api/gifts/mine': async route => route.fulfill({ json: published ? [{ ...ownGift, details: { title: 'Фотоаппарат' } }] : [] }),
    '/api/gift-drafts': async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: draft ? [draft] : [] })
      const body = route.request().postDataJSON()
      draft = makeDraft(body.id, body.fields)
      return route.fulfill({ json: draft })
    },
    '/api/gift-drafts/*': async route => {
      if (route.request().url().includes('/publish')) { published = true; return route.fulfill({ json: {} }) }
      const body = route.request().postDataJSON()
      draft = makeDraft(draft.id, body.fields)
      return route.fulfill({ json: draft })
    },
  })
  const dialog = await openCreate(page)
  await shot(page, info, 'owner-create-empty', dialog)
  await dialog.locator('[name="title"]').fill('Фотоаппарат')
  await dialog.locator('[name="photo"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: image })
  await expect(dialog.getByRole('img', { name: 'Фото желания' })).toBeVisible()
  await shot(page, info, 'owner-create-photo', dialog)
  await dialog.getByRole('button', { name: 'Добавить вариант' }).click()
  await dialog.locator('[name="variantTitles"]').fill('Компактная модель')
  await dialog.locator('[name="variantDescriptions"]').fill('Лёгкая камера для путешествий')
  await dialog.locator('[name="variantPrices"]').fill('25000')
  await dialog.getByText('Видно только мне').click()
  await expect(dialog.getByText('Черновик сохранён')).toBeVisible({ timeout: 10000 })
  await shot(page, info, 'owner-create-variant-visibility', dialog)
  await dialog.getByRole('button', { name: 'Добавить желание' }).click()
  await expect.poll(() => published).toBeTruthy()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Фотоаппарат' })).toBeVisible()
  await shot(page, info, 'owner-published')
})

test('owner selects and deletes a saved draft', async ({ page }, info) => {
  let drafts = [makeDraft('d1')]
  await mockBoard(page, {
    '/api/gift-drafts': async route => route.fulfill({ json: drafts }),
    '/api/gift-drafts/*': async route => {
      if (route.request().method() === 'DELETE') { drafts = []; return route.fulfill({ json: {} }) }
      return route.fulfill({ json: drafts[0] })
    },
  })
  const dialog = await openCreate(page)
  const list = await showDrafts(dialog)
  await expect(list.getByRole('button', { name: /Черновик книги/ }).first()).toBeVisible()
  await shot(page, info, 'owner-draft-list')
  await list.getByRole('button', { name: /Черновик книги/ }).first().click()
  await expect(dialog.locator('[name="title"]')).toHaveValue('Черновик книги')
  await shot(page, info, 'owner-draft-selected', dialog)
  const reopened = await showDrafts(dialog)
  await reopened.getByRole('button', { name: 'Удалить черновик «Черновик книги»' }).click()
  await expect.poll(() => drafts.length).toBe(0)
  const empty = await showDrafts(dialog)
  await expect(empty.getByText('Черновиков пока нет')).toBeVisible()
  await shot(page, info, 'owner-draft-deleted', dialog)
})

test('owner sees a draft save failure and preserves unsaved text', async ({ page }, info) => {
  await mockBoard(page, {
    '/api/gift-drafts': async route => route.request().method() === 'POST'
      ? route.fulfill({ status: 503, json: { message: 'Ошибка сохранения' } })
      : route.fulfill({ json: [] }),
  })
  const dialog = await openCreate(page)
  await dialog.locator('[name="title"]').fill('Несохранённый текст')
  await expect(dialog.locator('.gift-drafts-dialog__error')).toBeVisible({ timeout: 10000 })
  await shot(page, info, 'owner-draft-save-failure', dialog)
  await transition(page, info, 'owner-draft-discard-warning', () => dialog.getByRole('button', { name: 'Закрыть', exact: true }).first().click(), dialog)
  await expect(dialog.getByText('Не удалось сохранить последние изменения.', { exact: false })).toBeVisible()
  await dialog.getByRole('button', { name: 'Вернуться к форме' }).click()
  await expect(dialog.locator('[name="title"]')).toHaveValue('Несохранённый текст')
  await shot(page, info, 'owner-draft-kept', dialog)
})

test('owner edits, archives, restores and deletes a wish', async ({ page }, info) => {
  let gift = structuredClone(ownGift)
  await mockBoard(page, {
    '/api/gifts/mine': async route => route.fulfill({ json: gift ? [gift] : [] }),
    '/api/gifts/own': async route => {
      if (route.request().method() === 'DELETE') { gift = null; return route.fulfill({ json: {} }) }
      const body = route.request().postDataJSON()
      gift.details = { ...gift.details, title: body.title, comment: body.comment }
      return route.fulfill({ json: gift })
    },
    '/api/gifts/own/archive': async route => { gift.archived = true; return route.fulfill({ json: gift }) },
    '/api/gifts/own/restore': async route => { gift.archived = false; return route.fulfill({ json: gift }) },
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Мой вишлист' }).click()
  await page.getByRole('button', { name: 'Моё желание' }).click()
  let dialog = page.getByRole('dialog')
  await shot(page, info, 'owner-details', dialog)
  await dialog.getByRole('button', { name: 'Редактировать' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Редактировать желание' })).toBeVisible()
  await dialog.locator('[name="comment"]').fill('Новое описание')
  await dialog.getByText('Видно только мне').click()
  await shot(page, info, 'owner-edit-visibility', dialog)
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect.poll(() => gift.details.comment).toBe('Новое описание')
  await page.getByRole('button', { name: 'Моё желание' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Исполнено' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Желание исполнено?' })).toBeVisible()
  await shot(page, info, 'owner-archive-confirm', dialog)
  await dialog.getByRole('button', { name: 'Исполнено' }).click()
  await expect.poll(() => gift.archived).toBeTruthy()
  await page.getByRole('button', { name: 'Меню' }).click()
  await page.getByRole('button', { name: 'Архив желаний' }).click()
  await page.getByRole('button', { name: 'Моё желание' }).click()
  dialog = page.getByRole('dialog')
  await shot(page, info, 'owner-archived', dialog)
  await dialog.getByRole('button', { name: 'Вернуть' }).click()
  await expect.poll(() => gift.archived).toBeFalsy()
  await page.getByRole('button', { name: 'Меню' }).click()
  await page.getByRole('button', { name: 'Активные желания' }).click()
  await page.getByRole('button', { name: 'Мой вишлист' }).click()
  await page.getByRole('button', { name: 'Моё желание' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить желание' }).click()
  dialog = page.getByRole('dialog')
  await shot(page, info, 'owner-delete-confirm', dialog)
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect.poll(() => gift).toBeNull()
  await shot(page, info, 'owner-deleted')
})



test('owner filters wishes and edits visibility of an imported wish', async ({ page }, info) => {
  const imported = { ...structuredClone(ownGift), id: 'imported', details: { title: 'Импортированное желание' }, fromOhmywishes: true }
  const privateGift = { ...structuredClone(ownGift), id: 'private', details: { title: 'Личное желание' }, visibility: { allCompanies: false, companyIds: [] } }
  let saved
  await mockBoard(page, {
    '/api/gifts/mine': [imported, privateGift],
    '/api/gifts/imported/visibility': async route => { saved = route.request().postDataJSON(); return route.fulfill({ json: {} }) },
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Мой вишлист' }).click()
  await page.getByRole('button', { name: 'Только мне' }).click()
  await expect(page.getByRole('button', { name: 'Личное желание' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Импортированное желание' })).toHaveCount(0)
  await shot(page, info, 'owner-filter-private')
  await page.getByRole('button', { name: 'Все компании' }).click()
  await page.getByRole('button', { name: 'Импортированное желание' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Редактировать' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Редактировать желание' })).toBeVisible()
  await dialog.getByText('Видно только мне').click()
  await shot(page, info, 'owner-import-visibility', dialog)
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect.poll(() => saved).toEqual({ allCompanies: false, companyIds: [] })
})


test('owner resolves a draft version conflict by loading the saved version', async ({ page }, info) => {
  const draft = makeDraft('conflict')
  let gets = 0
  await mockBoard(page, {
    '/api/gift-drafts': [draft],
    '/api/gift-drafts/*': async route => {
      if (route.request().method() === 'PUT') return route.fulfill({ status: 409, json: { message: 'Версия черновика изменилась' } })
      gets += 1
      return route.fulfill({ json: gets === 1 ? draft : makeDraft('conflict', { ...fields, title: 'Свежая версия' }) })
    },
  })
  const dialog = await openCreate(page)
  const list = await showDrafts(dialog)
  await list.getByRole('button', { name: /Черновик книги/ }).first().click()
  await dialog.locator('[name="title"]').fill('Мои изменения')
  await expect(dialog.getByRole('button', { name: 'Загрузить свежую версию' })).toBeVisible({ timeout: 10000 })
  await expect(dialog.locator('[name="title"]')).toHaveValue('Мои изменения')
  await shot(page, info, 'owner-draft-conflict', dialog)
  await dialog.getByRole('button', { name: 'Загрузить свежую версию' }).click()
  await expect(dialog.getByRole('heading', { name: 'Отменить правки?' })).toBeVisible()
  await shot(page, info, 'owner-draft-conflict-warning', dialog)
  await dialog.getByRole('button', { name: 'Загрузить версию' }).click()
  await expect(dialog.locator('[name="title"]')).toHaveValue('Свежая версия')
  await shot(page, info, 'owner-draft-conflict-resolved', dialog)
})
