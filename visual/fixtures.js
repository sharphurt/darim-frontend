// Детерминированная доска для локальной записи. Реальные сервисы не вызываются.
const viewer = { id: 'viewer', name: 'Даритель' }
const owner = { id: 'owner', name: 'Аля' }
const friend = { id: 'friend', name: 'Макс' }
const company = { id: 'company', name: 'Друзья', members: [viewer, owner, friend] }

const gifts = [
  {
    id: 'mouse', owner, details: { title: 'Компьютерная мышь', comment: 'Подойдёт любой цвет.' },
    participation: { mode: 'free' }, variantsVersion: 'version-1',
    variants: [
      { id: 'pebble', title: 'Logitech Pebble 2', price: 3500, description: 'Компактная и тихая мышь для поездок.', url: 'https://example.com/pebble' },
      { id: 'keychron', title: 'Keychron M3 Mini', price: 5900, description: 'Лёгкая мышь с возможностью переключаться между устройствами. Подойдёт для работы и поездок.', url: 'https://example.com/keychron' },
      { id: 'master', title: 'Logitech MX Master 3S', price: 8900, description: 'Беспроводная модель для работы с боковым колесом и тихими кнопками.', url: 'https://example.com/master' },
    ],
  },
  { id: 'book', owner, details: { title: 'Книга', comment: 'Люблю научную фантастику.', price: 1200 }, participation: { mode: 'free' } },
  { id: 'headphones', owner: friend, details: { title: 'Наушники', price: 4500 }, participation: { mode: 'solo', isMine: false } },
]

export async function mockBoard(page) {
  await page.addInitScript(() => localStorage.setItem('darim.wishlist-display-mode', 'table'))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort()
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) return route.continue()
    const data = {
      '/api/me': { user: viewer, company, companies: [company] },
      '/api/auth-info': {},
      '/api/csrf': { token: 'visual-demo' },
      '/api/gifts': gifts,
      '/api/card-artwork': [],
      '/api/gifts/mine': [],
      '/api/gifts/giving': [],
    }
    if (!(url.pathname in data)) return route.fulfill({ status: 404, json: { message: 'Not mocked' } })
    return route.fulfill({ json: data[url.pathname] })
  })
}
