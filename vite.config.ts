import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Relative URLs, so the build works at a domain root and under /animal-vote/ alike.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
})
