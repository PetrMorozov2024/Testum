import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export default defineConfig({
  root: 'client',
  // Разделы приложения используют хеш. Неизвестный путь не должен открывать каталог.
  appType: 'mpa',
  plugins: [
    react(),
    {
      name: 'testum-not-found',
      configureServer(server) {
        return () => {
          server.middlewares.use((req, res, next) => {
            const path = req.url?.split('?')[0];
            if (
              path === '/index.html' ||
              path === '/api' ||
              !['GET', 'HEAD'].includes(req.method ?? '') ||
              !req.headers.accept?.includes('text/html')
            )
              return next();
            res.writeHead(404, {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(readFileSync(join(server.config.publicDir, '404.html')));
          });
        };
      },
    },
  ],
  build: { outDir: '../dist/client', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.local/**',
        '**/*.dpapi',
        '**/server/**',
        '**/scripts/**',
        '**/docs/**',
      ],
    },
    proxy: { '/api/': 'http://127.0.0.1:3000' },
  },
});
