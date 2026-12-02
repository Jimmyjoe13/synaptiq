import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    proxy: {
      '/v1': { target: 'http://127.0.0.1:8010', changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:8010', changeOrigin: true },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
