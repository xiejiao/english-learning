import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/en/',
  plugins: [vue()],
  build: {
    // Keep min-width and max-width queries readable by older mobile WebViews.
    cssTarget: ['chrome100', 'safari15'],
  },
  server: {
    host: '127.0.0.1',
    port: 5178,
    strictPort: true,
  },
})
