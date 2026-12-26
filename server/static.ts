import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';

/**
 * Configures development Vite middleware or production static asset serving
 * with proper cache headers and SPA fallback routing.
 */
export async function mountFrontendMiddleware(
  app: Express,
  options: { isProd: boolean; rootDir: string }
): Promise<void> {
  if (!options.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    return;
  }

  const distPath = path.resolve(options.rootDir, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  if (!fs.existsSync(distPath)) return;

  app.use(
    express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  app.get('/assets/*', (_req, res) => {
    res.status(404).type('text/plain').send('Asset not found');
  });
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.sendFile(distIndexPath);
  });
}
