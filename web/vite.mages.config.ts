import { cpSync, createReadStream, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;
const LEGACY_SRC = resolve(root, '../static');
const LEGACY_DIRS = ['informatics', 'ai'];

function standaloneMagesPlugin(): Plugin {
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.js': 'text/javascript',
    '.css': 'text/css',
  };
  const serve: Plugin['configureServer'] = (server) => {
    server.middlewares.use('/legacy', (req, res, next) => {
      const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
      const file = resolve(LEGACY_SRC, `.${path}`);
      const allowed = LEGACY_DIRS.some((d) => file.startsWith(resolve(LEGACY_SRC, d) + '/'));
      if (!allowed || !existsSync(file) || !statSync(file).isFile()) return next();
      res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
      createReadStream(file).pipe(res);
    });
    server.middlewares.use((req, _res, next) => {
      const path = (req.url ?? '').split('?')[0];
      if (!path.startsWith('/api') && !path.startsWith('/legacy') && !path.startsWith('/preview') && !extname(path) && (req.headers.accept ?? '').includes('text/html')) {
        req.url = '/mages/index.html';
      }
      next();
    });
  };
  return {
    name: 'waio-standalone-mages',
    configureServer: serve,
    configurePreviewServer: serve as Plugin['configurePreviewServer'],
    closeBundle() {
      const out = resolve(root, 'dist-mages');
      // Promote dist-mages/mages/index.html -> dist-mages/index.html so Mages serves at root '/'.
      const nested = resolve(out, 'mages/index.html');
      if (existsSync(nested)) {
        renameSync(nested, resolve(out, 'index.html'));
        rmSync(resolve(out, 'mages'), { recursive: true, force: true });
      }
      for (const d of LEGACY_DIRS) {
        const src = resolve(LEGACY_SRC, d);
        if (existsSync(src)) cpSync(src, resolve(out, 'legacy', d), { recursive: true });
      }
    },
  };
}

/**
 * Standalone Mages learning portal build (mages.wafricanio.org).
 * Serves Mages at root '/' with VITE_MAGES_BASE='/'.
 */
export default defineConfig({
  base: '/',
  define: {
    'import.meta.env.VITE_MAGES_BASE': JSON.stringify('/'),
  },
  plugins: [standaloneMagesPlugin()],
  build: {
    outDir: 'dist-mages',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        mages: resolve(root, 'mages/index.html'),
        preview: resolve(root, 'preview/index.html'),
      },
    },
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
});
