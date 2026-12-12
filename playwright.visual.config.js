import { defineConfig } from '@playwright/test'

const port = process.env.VISUAL_PORT || '5187'
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Invalid VISUAL_PORT')
const baseURL = `http://127.0.0.1:${port}`

const devices = [
  { name: 'mobile', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
]

export default defineConfig({
  workers: 2,
  testDir: './visual',
  testMatch: '**/*.spec.js',
  outputDir: './test-results',
  reporter: [['line'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: { baseURL, screenshot: 'only-on-failure' },
  projects: devices.map(({ name, viewport }) => ({
    name,
    use: { viewport, video: { mode: 'on', size: viewport }, reducedMotion: 'no-preference', ...(name === 'mobile' ? { hasTouch: true, isMobile: true } : {}) },
  })),
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
})
