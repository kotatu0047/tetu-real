import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 相対パスで出力し、GitHub Pages のサブパス（/tetu-real/）でもローカルでも動くようにする
  base: './',
})
