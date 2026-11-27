// The article editor on its own, from source: `npm run demo`.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: new URL('.', import.meta.url).pathname,
  plugins: [react()],
  server: { port: Number(process.env.PORT ?? 5480) },
})
