import test from 'node:test'
import assert from 'node:assert/strict'
import { readDraftFields } from '../src/wishlist/draftFields.js'

test('draft snapshots preserve incomplete fields and ordered variants', () => {
  const form = new FormData()
  form.set('title', '')
  form.set('url', ' магазин.')
  form.set('price', '123,')
  form.append('variantTitles', '')
  form.append('variantUrls', 'https://')
  form.append('variantPrices', '-')
  form.append('variantDescriptions', '')
  form.append('companyIds', 'company')
  assert.deepEqual(readDraftFields(form), {
    title: '', url: ' магазин.', price: '123,', comment: '',
    companyIds: ['company'], unlimited: false,
    variants: [{ title: '', url: 'https://', price: '-', description: '' }],
  })
})
