import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const darimServer = 'http://127.0.0.1:5080'

export default defineConfig({
  plugins: [react()],
  cacheDir: process.env.VISUAL_PORT && /^\d{1,5}$/.test(process.env.VISUAL_PORT)
    ? `node_modules/.vite-visual-${process.env.VISUAL_PORT}` : undefined,
  server: {
    proxy: {
      '/api': darimServer,
      '/auth': darimServer,
    },
  },
})
