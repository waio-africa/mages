/// <reference types="vitest/config" />
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;
/** Legacy Mage Academy lessons (../static): served untouched at /legacy/ until each is ported. */
const LEGACY_SRC = resolve(root, '../static');
const LEGACY_DIRS = ['informatics', 'ai'];

function legacyLessons(): Plugin {
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.css': 'text/css' };
  const serve: Plugin['configureServer'] = (server) => {
    server.middlewares.use('/legacy', (req, res, next) => {
      const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
      const file = resolve(LEGACY_SRC, `.${path}`);
      const allowed = LEGACY_DIRS.some((d) => file.startsWith(resolve(LEGACY_SRC, d) + '/'));
      if (!allowed || !existsSync(file) || !statSync(file).isFile()) return next();
      res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
      createReadStream(file).pipe(res);
    });
  };
  return {
    name: 'waio-legacy-lessons',
    configureServer: serve,
    configurePreviewServer: serve as Plugin['configurePreviewServer'],
    closeBundle() {
      for (const d of LEGACY_DIRS) cpSync(resolve(LEGACY_SRC, d), resolve(root, 'dist/legacy', d), { recursive: true });
    },
  };
}

/** Deep links like /mages/lesson/x must load the Mages app, not the site's index.html. */
function magesFallback(): Plugin {
  const rewrite: Plugin['configureServer'] = (server) => {
    server.middlewares.use((req, _res, next) => {
      const path = (req.url ?? '').split('?')[0];
      if (/^\/mages(\/|$)/.test(path) && !extname(path) && (req.headers.accept ?? '').includes('text/html')) {
        req.url = '/mages/index.html';
      }
      next();
    });
  };
  return { name: 'waio-mages-fallback', configureServer: rewrite, configurePreviewServer: rewrite as Plugin['configurePreviewServer'] };
}

// Multi-page build:
//   /            public WAIO site      (wafricanio.org)
//   /mages/      learning portal       (mages.wafricanio.org via Vercel host rewrite)
//   /legacy/     legacy lessons shown inside Mages
//   /styleguide/ design-system review page (not linked from the site)
export default defineConfig({
  plugins: [legacyLessons(), magesFallback()],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        site: resolve(root, 'index.html'),
        mages: resolve(root, 'mages/index.html'),
        styleguide: resolve(root, 'styleguide/index.html'),
        preview: resolve(root, 'preview/index.html'),
      },
    },
  },
  server: {
    // FastAPI dev server (uvicorn api.index:app --reload)
    proxy: { '/api': 'http://127.0.0.1:8000' },
    allowedHosts: [
      '.ngrok-free.app'
    ]

  },


  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
