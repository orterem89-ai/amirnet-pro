import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH lets the same build run at a domain root ("/") or a sub-path such as GitHub Pages ("/amirnet-pro/").
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'AMIRNET PRO – הכנה למבחן אמירנט',
        short_name: 'AMIRNET PRO',
        description: 'הכנה חכמה ואישית למבחן אמירנט',
        lang: 'he',
        dir: 'rtl',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#f5f6fb',
        theme_color: '#4b45e0',
        categories: ['education'],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: `${base}index.html`,
        runtimeCaching: [
          {
            // learning content (same for every student) — network first, cached copy when offline
            urlPattern: ({ url }) => /\/rest\/v1\/(vocab_words|questions|passages|mock_exams)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'amirnet-content', networkTimeoutSeconds: 6, expiration: { maxEntries: 60, maxAgeSeconds: 30 * 86400 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 700 },
});
