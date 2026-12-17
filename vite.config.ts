import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Served from the domain root. Set BASE_PATH (e.g. "/siddur/") to host under a subpath.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Siddur',
        short_name: 'Siddur',
        description: 'A siddur reader built on Sefaria texts.',
        lang: 'he',
        theme_color: '#1f3a5f',
        background_color: '#fbf8f2',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}'],
        runtimeCaching: [
          {
            // Tables of contents and texts: serve from cache instantly (works offline),
            // refresh in the background so Sefaria corrections arrive eventually.
            urlPattern: ({ url }) => url.origin === 'https://www.sefaria.org' && url.pathname.startsWith('/api/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'sefaria-api',
              expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
