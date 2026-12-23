import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { sql } from 'drizzle-orm';
import { createGoogleVerifier, type GoogleVerifier } from './auth/google';
import { requireCsrfHeader } from './auth/middleware';
import { authRoutes, meRoutes } from './auth/routes';
import type { Config } from './config';
import type { Db } from './db/client';
import { rateLimit } from './middleware/rateLimit';
import { EventHub } from './sync/events';
import { groupRoutes } from './groups/routes';
import { photoRoutes } from './photos/routes';
import { syncRoutes } from './sync/routes';

export interface AppDeps {
  config: Config;
  db: Db;
  /** Injected in tests; defaults to real Google token verification. */
  verifyGoogle?: GoogleVerifier;
  /** Live change events; one per process. */
  events?: EventHub;
}

/**
 * The HTTP app, independent of how it is served (Node server, tests, any container host).
 */
export function createApp({ config, db, verifyGoogle, events = new EventHub() }: AppDeps) {
  const app = new Hono();

  app.use(
    '*',
    secureHeaders({
      // Google's sign-in popup needs to talk back to the opener window.
      crossOriginOpenerPolicy: 'same-origin-allow-popups',
      // Only our own code, Google sign-in, and the receipt reader (from jsDelivr, run in a worker).
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client', 'https://cdn.jsdelivr.net', "'wasm-unsafe-eval'"],
        workerSrc: ["'self'", 'blob:'],
        // googleusercontent (profile photos) is needed here as well as in imgSrc: the service worker
        // fetches them to cache them, and its fetches count as connections, not images.
        connectSrc: ["'self'", 'https://accounts.google.com/gsi/', 'https://cdn.jsdelivr.net', 'https://*.googleusercontent.com'],
        frameSrc: ['https://accounts.google.com/gsi/'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
        fontSrc: ["'self'", 'data:'],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      // Lets the receipt photo picker and camera work; nothing else.
      permissionsPolicy: { camera: ['self'], microphone: [], geolocation: [] },
    }),
  );
  app.use(
    '/api/*',
    cors({
      origin: config.APP_ORIGIN,
      credentials: true,
      allowHeaders: ['Content-Type', 'X-CSRF'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
    }),
  );
  app.use('/api/*', requireCsrfHeader);
  // Big enough for a long offline sync batch; stops anyone posting huge bodies.
  app.use('/api/*', bodyLimit({ maxSize: 2 * 1024 * 1024, onError: (c) => c.json({ error: 'That request is too large' }, 413) }));
  app.use('/api/*', rateLimit({ windowMs: 60_000, max: 600, key: 'api', trustedHops: config.TRUST_PROXY_HOPS }));
  app.use('/api/auth/*', rateLimit({ windowMs: 60_000, max: 30, key: 'auth', trustedHops: config.TRUST_PROXY_HOPS }));

  /** Liveness + database check for load balancers and container hosts. */
  app.get('/healthz', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true, db: 'up' });
    } catch {
      return c.json({ ok: false, db: 'down' }, 503);
    }
  });

  app.get('/api/version', (c) => c.json({ name: 'ttmm-api', version: '0.1.0' }));

  app.route('/api/auth', authRoutes({ config, db, verifyGoogle: verifyGoogle ?? createGoogleVerifier(config.GOOGLE_CLIENT_ID) }));
  app.route('/api/me', meRoutes({ config, db, events }));
  app.route('/api/sync', syncRoutes({ config, db, events }));
  app.route('/api/groups', groupRoutes({ config, db, events }));
  app.route('/api/photos', photoRoutes({ config, db, events }));

  app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'not_found' }, 404) : c.text('Not found', 404)));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'Something went wrong on our side' }, 500);
  });

  return app;
}
