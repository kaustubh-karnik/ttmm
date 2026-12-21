import { createHash, randomBytes } from 'node:crypto';
import { sign, verify } from 'hono/jwt';

export const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days, rotated on every use

export const ACCESS_COOKIE = 'ttmm_at';
export const REFRESH_COOKIE = 'ttmm_rt';

export async function signAccessToken(userId: string, secret: string, now = Math.floor(Date.now() / 1000)) {
  return sign({ sub: userId, iat: now, exp: now + ACCESS_TTL_SECONDS, typ: 'access' }, secret, 'HS256');
}

/** Returns the user id, or null if the token is missing, expired or tampered with. */
export async function verifyAccessToken(token: string | undefined, secret: string): Promise<string | null> {
  if (!token) return null;
  try {
    const payload = await verify(token, secret, 'HS256');
    return payload.typ === 'access' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Opaque random refresh token; only its SHA-256 hash is stored. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}
