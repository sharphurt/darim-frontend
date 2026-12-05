const priceFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
})

export function safeLink(value) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    return undefined
  }
}

export function cardPhoto(gift) {
  if (gift.photoVersion) return `/api/gifts/${gift.id}/photo/${gift.photoVersion}`
  return safeLink(gift.photoUrl)
}

export const formatPrice = value => value == null ? '' : priceFormat.format(value)

function giftPrices(gift) {
  return gift.variants?.length ? gift.variants.map(variant => variant.price) : [gift.details.price]
}

export function minimumGiftPrice(gift) {
  const prices = giftPrices(gift).filter(price => price != null)
  return prices.length ? Math.min(...prices) : null
}

export function matchesGiftBudget(gift, budget) {
  return budget === '' || giftPrices(gift).some(price => price != null && price <= Number(budget))
}

export function formatGiftPrice(gift) {
  const allPrices = giftPrices(gift)
  const prices = allPrices.filter(price => price != null)
  if (!prices.length) return ''
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const range = min === max ? formatPrice(min) : `${formatPrice(min)} – ${formatPrice(max)}`
  return prices.length === allPrices.length ? range : `${range} · есть варианты без цены`
}

export function giftBadge(gift) {
  const state = gift.participation
  if (gift.archived) return ''
  if (gift.ownUnlimitedBooking?.delivered) return 'Подарено'
  if (gift.unlimited && state?.isMine) return 'Вы забронировали подарок'
  if (state?.bought) return 'Подарок уже куплен'
  if (state?.isMine) return state.mode === 'split' ? 'Вы участвуете в распиле' : 'Вы забронировали подарок'
  if (state?.mode === 'external') return 'Подарок забронирован в Ohmywishes'
  if (state?.mode === 'split' && (state.open ?? state.taken < state.slots)) return 'Подарок пилится. Присоединяйтесь!'
  if (state && state.mode !== 'free') return 'Подарок уже занят'
  return ''
}

const bookingPlural = new Intl.PluralRules('ru')

export function unlimitedBookingCount(gift) {
  const count = gift.unlimitedBookings?.activeCount
  if (!count) return ''
  const plural = bookingPlural.select(count)
  if (plural === 'one') return `Забронировал ${count} человек`
  return `Забронировали ${count} ${plural === 'few' ? 'человека' : 'человек'}`
}

export function groupGifts(gifts) {
  const groups = new Map()
  for (const gift of gifts) {
    if (!groups.has(gift.owner.id)) groups.set(gift.owner.id, { owner: gift.owner, gifts: [] })
    groups.get(gift.owner.id).gifts.push(gift)
  }
  return [...groups.values()]
}

export function matchesWishlistCompany(visibility, company) {
  if (!company) return true
  if (company === 'private') return !visibility?.allCompanies && !visibility?.companyIds?.length
  return Boolean(visibility?.allCompanies || visibility?.companyIds?.includes(company))
}

export function variantSelection(form) {
  const variantId = form.get('variantId')
  return variantId ? { variantId, variantsVersion: form.get('variantsVersion') } : {}
}
