import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'
import paquet from './package.json' with { type: 'json' }

export default defineConfig({
  base: './', // fonctionne aussi dans un sous-dossier, comme sur GitHub Pages
  define: { __VERSION__: JSON.stringify(paquet.version) },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'prompt', // la nouvelle version attend « Mettre à jour » : prendre la main plus tôt supprime les fichiers de celle qui est ouverte
      manifest: {
        name: 'Mes tickets',
        short_name: 'Tickets',
        description: 'Mes prix et ma liste, à partir de mes tickets de caisse.',
        lang: 'fr',
        display: 'standalone',
        theme_color: '#0d7355',
        background_color: '#f1f8f4',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
        ],
        // Android seulement : iOS ne le gère pas.
        share_target: {
          action: './partager',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'tickets', accept: ['application/pdf', '.pdf', 'image/jpeg', 'image/png'] }] },
        },
      },
      workbox: {
        clientsClaim: true,
        importScripts: ['partage.js'],
        globPatterns: ['**/*.{js,mjs,css,html,png,gz,bin}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  test: { include: ['tests/**/*.test.js'] },
})
