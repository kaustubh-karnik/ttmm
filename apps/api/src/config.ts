import { z } from 'zod';

/**
 * All configuration comes from environment variables, so the same Docker image runs on
 * AWS, Azure, Heroku or anywhere else. See .env.example.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  DATABASE_URL: z.string().url().default('postgres://ttmm:ttmm@localhost:5432/ttmm'),
  /** Public URL of the app, e.g. https://ttmmapp.tech (used for CORS and /pay links). */
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  /** OAuth client ID from Google Cloud Console (free). Needed from phase 3. */
  GOOGLE_CLIENT_ID: z.string().default(''),
  /** Long random string for signing session tokens. */
  JWT_SECRET: z.string().min(32).default('dev-only-secret-change-me-dev-only-secret'),
  /** Folder with the built web app to serve from the same origin (optional). */
  STATIC_DIR: z.string().optional(),
  /**
   * How many proxies/load balancers sit in front of the app and append to X-Forwarded-For
   * (Heroku, App Runner, Azure Container Apps, nginx: usually 1). 0 = use the direct connection.
   * Used to find the real client IP for rate limiting; a wrong value lets clients fake their IP.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** Run migrations on start-up (handy on simple hosts). */
  MIGRATE_ON_START: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === 'production' && cfg.JWT_SECRET.startsWith('dev-only')) {
    throw new Error('Set JWT_SECRET in production');
  }
  return cfg;
}
