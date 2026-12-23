import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'AP Agent',
          short_name: 'AP Agent',
          description: 'AP Agent — agentul personal vocal al lui CJ, în limba română, hibrid: modele AI comerciale și locale, cu control al costurilor.',
          theme_color: '#0b0914',
          background_color: '#0b0914',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/',
          lang: 'ro',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
          share_target: {
            action: '/',
            method: 'GET',
            params: {
              title: 'share_title',
              text: 'share_text',
              url: 'share_url',
            },
          },
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          // Bibliotecile grele nu se descarcă în avans pe telefon; intră în cache la prima folosire (mai jos).
          globIgnores: ['**/webllm.worker*.js', '**/vendor-{webllm,tfjs,transformers,mediapipe,onnx-vad,ocr,docs-pdf}-*.js'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/(webllm\.worker|vendor-)[^/]*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ap-biblioteci',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
              },
            },
            {
              urlPattern: /^\/api\/(library|laws)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'ap-library-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24,
                },
              },
            },
            {
              urlPattern: /^\/api\/(chat|voice-audio|scan-document|tts|workspace|integrations)\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = process.cwd();
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      // Bibliotecile mari în fișiere separate: se descarcă/păstrează în cache independent de codul aplicației.
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            // Înlocuitorul gol pentru modulele Node: singur, altfel trage după el TensorFlow (1 MB) la pornire.
            if (id.includes('__vite-browser-external')) return 'node-stub';
            if (!id.includes('node_modules')) return undefined;
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
            if (/[\\/]node_modules[\\/](@firebase|firebase)[\\/]/.test(id)) return 'vendor-firebase';
            if (/[\\/]node_modules[\\/]@google[\\/]genai[\\/]/.test(id)) return 'vendor-genai';
            if (/[\\/]node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'vendor-motion';
            if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) return 'vendor-icons';
            if (/[\\/]node_modules[\\/](pdf-lib|@pdf-lib|jspdf|jszip)[\\/]/.test(id)) return 'vendor-docs-pdf';
            if (/[\\/]node_modules[\\/](onnxruntime-web|@ricky0123\/vad-web)[\\/]/.test(id)) return 'vendor-onnx-vad';
            if (/[\\/]node_modules[\\/](rxdb|rxjs)[\\/]/.test(id)) return 'vendor-rxdb';
            if (/[\\/]node_modules[\\/](tesseract\.js|ppu-paddle-ocr|ppu-ocv)[\\/]/.test(id)) return 'vendor-ocr';
            if (/[\\/]node_modules[\\/]@mlc-ai[\\/]web-llm[\\/]/.test(id)) return 'vendor-webllm';
            if (/[\\/]node_modules[\\/]@tensorflow[\\/]/.test(id)) return 'vendor-tfjs';
            if (/[\\/]node_modules[\\/]@mediapipe[\\/]/.test(id)) return 'vendor-mediapipe';
            if (/[\\/]node_modules[\\/]@huggingface[\\/]/.test(id)) return 'vendor-transformers';
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(process.cwd(), '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
