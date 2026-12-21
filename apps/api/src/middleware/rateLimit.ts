import { createMiddleware } from 'hono/factory';
import { clientIp } from './clientIp';

/**
 * Small fixed-window rate limiter kept in memory. Fine for a single container; if the app is
 * ever scaled out to many instances, put the host's own rate limiting in front as well.
 */
export function rateLimit({ windowMs, max, key = 'global', trustedHops = 0 }: { windowMs: number; max: number; key?: string; trustedHops?: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return createMiddleware(async (c, next) => {
    const ip = clientIp(c, trustedHops);
    const k = `${key}:${ip}`;
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
      if (hits.size > 10_000) for (const [hk, v] of hits) if (v.resetAt <= now) hits.delete(hk);
    }
    entry.count += 1;
    if (entry.count > max) {
      c.header('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return c.json({ error: 'Too many requests, try again in a moment' }, 429);
    }
    await next();
  });
}
