import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

// the hub: see server/src/main.ts
const HUB = `http://127.0.0.1:${process.env.XTEAM_PORT ?? 4317}`

export default defineConfig({
  plugins: [preact()],
  server: {
    proxy: {
      '/api': { target: HUB },
    },
  },
})
