import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'TTMM — Tu Tera, Main Mera',
        short_name: 'TTMM',
        description: 'Split bills, not friendships. Free, offline-first expense splitting.',
        theme_color: '#EFEAFF',
        background_color: '#EFEAFF',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Only link-preview crawlers need this image, so don't download it to every device.
        globIgnores: ['**/node_modules/**/*', 'social-preview.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Google profile pictures
            urlPattern: ({ url }) => url.hostname.endsWith('googleusercontent.com'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'avatars', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            // Bill photos already viewed on this device, so they open offline. A photo never changes,
            // so the cached copy is always right. Wiped on sign-out (clearLocalData).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bill-photos',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
            },
          },
          {
            // The receipt reader (Tesseract engine and English data), downloaded on first scan.
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' && /tesseract/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'receipt-reader', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than app code, so they stay cached across releases. Only split
        // out libraries with no imports back into the app's chunks: anything else (e.g. @base-ui, which
        // shares helpers with the main chunk) creates a circular chunk and crashes at start-up.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(id)) return 'react';
          if (/[\\/](dexie|dexie-react-hooks)[\\/]/.test(id)) return 'dexie';
          if (/[\\/]zod[\\/]/.test(id)) return 'zod';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
});
