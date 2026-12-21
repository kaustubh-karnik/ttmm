import { createMiddleware } from 'hono/factory';
import { getCookie } from 'hono/cookie';
import { ACCESS_COOKIE, verifyAccessToken } from './tokens';

export type AuthEnv = { Variables: { userId: string } };

/** Requires a valid access cookie; sets `userId`. Clients refresh on 401 and retry. */
export function requireAuth(jwtSecret: string) {
  return createMiddleware<AuthEnv>(async (c, next) => {
    const userId = await verifyAccessToken(getCookie(c, ACCESS_COOKIE), jwtSecret);
    if (!userId) return c.json({ error: 'unauthenticated' }, 401);
    c.set('userId', userId);
    await next();
  });
}

/**
 * CSRF protection for cookie auth: every state-changing request must carry `X-CSRF: 1`.
 * Browsers can't add a custom header cross-site without a CORS preflight, and CORS only
 * allows our own origin.
 */
export const requireCsrfHeader = createMiddleware(async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.method !== 'OPTIONS' && c.req.header('x-csrf') !== '1') {
    return c.json({ error: 'csrf' }, 403);
  }
  await next();
});
