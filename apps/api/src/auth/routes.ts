import { isValidUpiId, normalizeUpiId } from '@ttmm/domain';
import { and, eq, gt, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { groupMembers, sessions, users } from '../db/schema';
import type { EventHub } from '../sync/events';
import { memberUserIds } from '../sync/service';
import { GoogleAuthError, type GoogleVerifier } from './google';
import { requireAuth, type AuthEnv } from './middleware';
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  hashToken,
  newRefreshToken,
  REFRESH_COOKIE,
  REFRESH_TTL_SECONDS,
  signAccessToken,
} from './tokens';

/** How long a just-replaced refresh token still works (for tabs that refreshed at the same moment). */
const ROTATION_GRACE_MS = 60_000;

export interface AuthDeps {
  config: Config;
  db: Db;
  verifyGoogle: GoogleVerifier;
}

type UserRow = typeof users.$inferSelect;

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatarUrl,
    upiId: u.upiId,
    defaultCurrency: u.defaultCurrency,
  };
}
export type PublicUser = ReturnType<typeof publicUser>;

const profilePatch = z
  .object({
    name: z.string().trim().min(1).max(60),
    upiId: z
      .string()
      .trim()
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .refine((v) => v === null || isValidUpiId(v), 'That doesn’t look like a UPI ID (name@bank)')
      .transform((v) => (v ? normalizeUpiId(v) : null)),
    defaultCurrency: z.string().length(3).toUpperCase(),
  })
  .partial();

export function authRoutes({ config, db, verifyGoogle }: AuthDeps) {
  const secure = config.NODE_ENV === 'production' || config.APP_ORIGIN.startsWith('https://');

  const setSessionCookies = async (c: Context, userId: string, refreshToken: string) => {
    setCookie(c, ACCESS_COOKIE, await signAccessToken(userId, config.JWT_SECRET), {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/api',
      maxAge: ACCESS_TTL_SECONDS,
    });
    setCookie(c, REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'Strict',
      path: '/api/auth',
      maxAge: REFRESH_TTL_SECONDS,
    });
  };
  const clearSessionCookies = (c: Context) => {
    deleteCookie(c, ACCESS_COOKIE, { path: '/api', secure });
    deleteCookie(c, REFRESH_COOKIE, { path: '/api/auth', secure });
  };

  const startSession = async (c: Context, userId: string) => {
    const token = newRefreshToken();
    await db.insert(sessions).values({
      id: crypto.randomUUID(),
      userId,
      refreshTokenHash: hashToken(token),
      userAgent: c.req.header('user-agent')?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
    });
    await setSessionCookies(c, userId, token);
  };

  const app = new Hono<AuthEnv>();

  /** The web app reads the Google client ID at runtime, so one image works on any domain. */
  app.get('/config', (c) => c.json({ googleClientId: config.GOOGLE_CLIENT_ID || null }));

  /** Sign in (or sign up) with the ID token from Google's button. */
  app.post('/google', async (c) => {
    const body = z.object({ credential: z.string().min(20).max(5000) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'bad_request' }, 400);

    let identity;
    try {
      identity = await verifyGoogle(body.data.credential);
    } catch (e) {
      return c.json({ error: e instanceof GoogleAuthError ? e.message : 'Google sign-in failed' }, 401);
    }
    if (!identity.emailVerified) return c.json({ error: 'Please verify your Google email first' }, 403);

    const now = new Date();
    const [user] = await db
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        googleSub: identity.sub,
        email: identity.email,
        name: identity.name,
        avatarUrl: identity.picture,
      })
      .onConflictDoUpdate({
        target: users.googleSub,
        // Keep the user's own edits to their name; refresh email and photo from Google.
        set: { email: identity.email, avatarUrl: identity.picture, updatedAt: now },
      })
      .returning();

    await startSession(c, user!.id);
    return c.json({ user: publicUser(user!) });
  });

  /** Swap a refresh token for a new access token. The refresh token is rotated every time. */
  app.post('/refresh', async (c) => {
    const token = getCookie(c, REFRESH_COOKIE);
    if (!token) return c.json({ error: 'unauthenticated' }, 401);
    const hash = hashToken(token);
    const now = new Date();
    const [session] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.refreshTokenHash, hash), gt(sessions.expiresAt, now)))
      .limit(1);
    if (!session) {
      // Another tab may have rotated this token a moment ago. Its response already set the new refresh
      // cookie, so hand out an access token and leave the cookies alone instead of signing everyone out.
      const [recent] = await db
        .select()
        .from(sessions)
        .where(and(eq(sessions.previousTokenHash, hash), gt(sessions.rotatedAt, new Date(now.getTime() - ROTATION_GRACE_MS)), gt(sessions.expiresAt, now)))
        .limit(1);
      if (recent) {
        setCookie(c, ACCESS_COOKIE, await signAccessToken(recent.userId, config.JWT_SECRET), { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: ACCESS_TTL_SECONDS });
        return c.json({ ok: true });
      }
      clearSessionCookies(c);
      return c.json({ error: 'unauthenticated' }, 401);
    }
    const next = newRefreshToken();
    // Only one concurrent refresh wins the rotation; the others fall into the grace path above on retry.
    const rotated = await db
      .update(sessions)
      .set({ refreshTokenHash: hashToken(next), previousTokenHash: hash, rotatedAt: now, expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000) })
      .where(and(eq(sessions.id, session.id), eq(sessions.refreshTokenHash, hash)))
      .returning({ id: sessions.id });
    if (rotated.length === 0) {
      setCookie(c, ACCESS_COOKIE, await signAccessToken(session.userId, config.JWT_SECRET), { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: ACCESS_TTL_SECONDS });
      return c.json({ ok: true });
    }
    await setSessionCookies(c, session.userId, next);
    return c.json({ ok: true });
  });

  app.post('/logout', async (c) => {
    const token = getCookie(c, REFRESH_COOKIE);
    if (token) await db.delete(sessions).where(eq(sessions.refreshTokenHash, hashToken(token)));
    clearSessionCookies(c);
    return c.json({ ok: true });
  });

  return app;
}

/** /api/me — the signed-in user's own profile. */
export function meRoutes({ config, db, events }: Omit<AuthDeps, 'verifyGoogle'> & { events?: EventHub }) {
  const app = new Hono<AuthEnv>();
  app.use('*', requireAuth(config.JWT_SECRET));

  app.get('/', async (c) => {
    const [user] = await db.select().from(users).where(eq(users.id, c.get('userId'))).limit(1);
    if (!user) return c.json({ error: 'unauthenticated' }, 401);
    return c.json({ user: publicUser(user) });
  });

  app.patch('/', async (c) => {
    const parsed = profilePatch.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'bad_request' }, 400);
    const [user] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, c.get('userId')))
      .returning();
    if (!user) return c.json({ error: 'unauthenticated' }, 401);
    if (parsed.data.upiId !== undefined) {
      // Friends see the new UPI ID in every group, so their pay links stay right.
      const changed = await db
        .update(groupMembers)
        .set({ upiId: user.upiId, version: sql`${groupMembers.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: new Date() })
        .where(and(eq(groupMembers.userId, user.id), sql`${groupMembers.upiId} is distinct from ${user.upiId}`))
        .returning({ groupId: groupMembers.groupId });
      const groupIds = [...new Set(changed.map((r) => r.groupId))];
      if (events && groupIds.length) events.notify(await memberUserIds(db, groupIds), groupIds);
    }
    return c.json({ user: publicUser(user) });
  });

  /**
   * Delete my account. Friends' balances must keep adding up, so my group memberships become
   * anonymous "left" members instead of disappearing. Sessions go with the user (cascade).
   */
  app.delete('/', async (c) => {
    const userId = c.get('userId');
    await db.transaction(async (tx) => {
      await tx
        .update(groupMembers)
        .set({
          userId: null,
          email: null,
          displayName: 'Former member',
          status: 'left',
          version: sql`${groupMembers.version} + 1`,
          seq: sql`nextval('sync_seq')`,
          updatedAt: new Date(),
        })
        .where(eq(groupMembers.userId, userId));
      await tx.delete(users).where(eq(users.id, userId));
    });
    deleteCookie(c, ACCESS_COOKIE, { path: '/api' });
    deleteCookie(c, REFRESH_COOKIE, { path: '/api/auth' });
    return c.json({ ok: true });
  });

  return app;
}
