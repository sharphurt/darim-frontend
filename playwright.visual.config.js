import { defineConfig } from '@playwright/test'

const devices = [
  { name: 'mobile', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
]

export default defineConfig({
  testDir: './visual',
  testMatch: '**/*.spec.js',
  outputDir: './test-results',
  reporter: [['line'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5187', screenshot: 'only-on-failure' },
  projects: devices.map(({ name, viewport }) => ({
    name,
    use: { viewport, video: { mode: 'on', size: viewport }, reducedMotion: 'no-preference', ...(name === 'mobile' ? { hasTouch: true, isMobile: true } : {}) },
  })),
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5187 --strictPort',
    url: 'http://127.0.0.1:5187',
    reuseExistingServer: false,
    timeout: 30000,
  },
})
