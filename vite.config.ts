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
              // vite-plugin-pwa assumes an SPA and injects a navigation
              // fallback to index.html unless it is disabled. Navigations must
              // reach the Worker: it decides whether a URL is a prerendered
              // public page, the app shell, a 301 or a real 404, and a cached
              // 200 would hide all of that. Only assets are precached.
              navigateFallback: null,
              // Content-addressed JS/CSS/manifests are immutable and the
              // precache manifest replaces them on update. Pippin's art and
              // Lottie JSONs live at stable /public/ paths (their URLs don't
              // change between deploys), so those must never be precached —
              // otherwise an old service-worker keeps serving pre-deploy
              // frames after a hard refresh. They go through runtime
              // StaleWhileRevalidate below instead.
              globPatterns: [
                'assets/**/*.{js,mjs,css,svg,png,ico,woff2}',
                'manifest.webmanifest',
                '*.html',
              ],
              runtimeCaching: [
                {
                  // Stable /public/ URLs (Pippin art, Lottie JSONs, wordmarks)
                  // revalidate on every navigation: a hard refresh after a
                  // deploy must never show pre-deploy sprites.
                  urlPattern: /^https:\/\/[^\/]+\/(pippin|pippin-lottie|wordmark[^\/]*|logo[^\/]*)\//i,
                  handler: 'StaleWhileRevalidate',
                  options: {
                    cacheName: 'memorisle-public',
                    expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 14 },
                    cacheableResponse: { statuses: [0, 200] },
                  },
                },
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
