import { defineConfig } from 'vite'

// OBS_API permet de développer contre une instance distante (API en lecture seule) :
//   OBS_API=https://<FQDN_TAILNET>:8443 npm run dev
const cible = process.env.OBS_API ?? 'http://127.0.0.1:8010'

export default defineConfig({
  server: {
    proxy: {
      '/v1': { target: cible, changeOrigin: true },
      '/health': { target: cible, changeOrigin: true },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
