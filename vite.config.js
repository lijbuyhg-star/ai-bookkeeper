// 檔案路徑：ai-bookkeeper/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // 使用相對路徑，確保部署到 GitHub Pages 任何子網址都能正常運作
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 偵測到新版網頁時自動在背景更新
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'AI 智能記帳',
        short_name: 'AI 記帳',
        description: '極簡、私有、支援自然語言與月結單解析的 AI 記帳 PWA',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        // 獨立 App 模式：在 iPhone 主畫面開啟時隱藏 Safari 網址列
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
})