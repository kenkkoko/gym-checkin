import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import masterCSS from '@master/css-vite'

export default defineConfig({
  base: './',
  plugins: [react(), masterCSS()],
})
