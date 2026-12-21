import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { runMigrations } from './db/migrate';

const config = loadConfig();
if (config.MIGRATE_ON_START) await runMigrations(config.DATABASE_URL);

const { db, close } = createDb(config.DATABASE_URL);
const app = createApp({ config, db });

// Optional: serve the built web app from the same origin (single-container deploys).
if (config.STATIC_DIR) {
  const root = path.resolve(config.STATIC_DIR);
  const indexHtml = await readFile(path.join(root, 'index.html'), 'utf8');
  // Hashed build files never change: cache them for a year. Everything else (index.html, sw.js,
  // manifest) must be checked each time, or installed apps would never see an update.
  app.use('/*', async (c, next) => {
    await next();
    if (c.res.ok && !c.res.headers.has('Cache-Control')) {
      c.header('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    }
  });
  app.use('/*', serveStatic({ root: path.relative(process.cwd(), root) }));
  // SPA fallback for client-side routes like /groups/123 or /pay?… (never for the API).
  app.get('*', (c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'not_found' }, 404) : c.html(indexHtml)));
}

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`TTMM API listening on http://localhost:${info.port}`);
});

const shutdown = async () => {
  server.close();
  await close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
