import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
  // use numeric IP to avoid DNS lookups for 'localhost' which can trigger ENOBUFS on Windows
  target: 'http://127.0.0.1:5175',
        changeOrigin: true,
        secure: false,
        
      },
    },
  },
})
