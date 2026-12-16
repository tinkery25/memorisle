import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const port = Number(process.env.PORT ?? 5173);
const previewPort = Number(process.env.PREVIEW_PORT ?? 4173);

export default defineConfig(({ isSsrBuild }) => ({
  base: '/',
  plugins: [
    react(),
    tailwindcss(),
    // The SSR build only renders public page markup for scripts/prerender.mjs.
    // It needs no service worker, manifest or chunk splitting.
    ...(isSsrBuild
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
            manifest: {
              name: 'Memorisle — Study Islands',
              short_name: 'Memorisle',
              description:
                'Turn PDFs and handwritten notes into study islands with quizzes, spaced review and a map that shows your progress.',
              theme_color: '#0b1b4d',
              background_color: '#f4efe5',
              display: 'standalone',
              orientation: 'portrait',
              scope: '/',
              start_url: '/app',
              categories: ['education', 'productivity'],
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
                {
                  src: '/pwa-512x512.png',
                  sizes: '512x512',
                  type: 'image/png',
                },
                {
                  src: '/pwa-maskable-512x512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
              ],
            },
            workbox: {
              cleanupOutdatedCaches: true,
              clientsClaim: true,
              skipWaiting: true,
              // The prerendered landing is also a valid boot document for every
              // client route. Never intercept /app or /login: those must reach
              // the Worker so the noindex headers and the correct shell stay
              // intact.
              navigateFallback: '/index.html',
              navigateFallbackDenylist: [/^\/app(?:\/|$)/, /^\/login(?:\/|$)/],
              globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2}'],
              runtimeCaching: [
                {
                  urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                  handler: 'StaleWhileRevalidate',
                  options: {
                    cacheName: 'google-fonts-stylesheets',
                  },
                },
                {
                  urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'google-fonts-webfonts',
                    expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 },
                    cacheableResponse: { statuses: [0, 200] },
                  },
                },
              ],
            },
            devOptions: {
              enabled: false,
            },
          }),
        ]),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port,
    strictPort: true,
    host: true,
    allowedHosts: true,
  },
  preview: {
    port: previewPort,
    strictPort: true,
    host: true,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: isSsrBuild
        ? {}
        : {
            manualChunks: {
              react: ['react', 'react-dom', 'react-router-dom'],
              query: ['@tanstack/react-query'],
              motion: ['framer-motion'],
              icons: ['lucide-react'],
            },
          },
    },
  },
}));
