import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';

/**
 * The client's IP. Behind N trusted proxies, each appends the address it saw to X-Forwarded-For,
 * so the real client is the Nth entry from the right; anything further left was sent by the client
 * and can't be trusted. With no proxies, use the socket address.
 */
export function clientIp(c: Context, trustedHops: number): string {
  if (trustedHops > 0) {
    const chain = (c.req.header('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const ip = chain[chain.length - trustedHops];
    if (ip) return ip;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown'; // tests and non-Node runtimes have no socket
  }
}
