import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { GoogleAuthError, type GoogleVerifier } from '../src/auth/google';
import { groupMembers, sessions, users } from '../src/db/schema';
import { testConfig, testDb } from './helpers';

let ctx: Awaited<ReturnType<typeof testDb>>;

/** Fake Google: a credential "good:<sub>" verifies; anything else fails. */
const fakeGoogle: GoogleVerifier = async (credential) => {
  if (!credential.startsWith('good:')) throw new GoogleAuthError('Google sign-in could not be verified');
  const sub = credential.slice(5);
  return { sub, email: `${sub}@gmail.com`, emailVerified: !sub.includes('unverified'), name: `User ${sub}`, picture: null };
};

const app = () => createApp({ config: testConfig, db: ctx.db, verifyGoogle: fakeGoogle });

/** Minimal cookie jar for app.request(). */
class Client {
  jar = new Map<string, string>();
  async req(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('X-CSRF', '1');
    if (init.body) headers.set('Content-Type', 'application/json');
    headers.set('Cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const res = await app().request(path, { ...init, headers });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [k, v] = pair!.split('=');
      if (!v || /max-age=0/i.test(c)) this.jar.delete(k!);
      else this.jar.set(k!, v);
    }
    return res;
  }
  signIn(sub: string) {
    return this.req('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: `good:${sub}${'x'.repeat(20)}` }) });
  }
}

beforeAll(async () => {
  ctx = await testDb();
});
afterAll(async () => {
  await ctx.close();
});

describe('Google sign-in', () => {
  it('creates the user and a session, then /me works', async () => {
    const c = new Client();
    const res = await c.signIn('alice');
    expect(res.status).toBe(200);
    const { user } = (await res.json()) as any;
    expect(user.email).toMatch(/^alice/);
    expect(c.jar.has('ttmm_at')).toBe(true);
    expect(c.jar.has('ttmm_rt')).toBe(true);

    const me = await c.req('/api/me');
    expect(me.status).toBe(200);
    expect(((await me.json()) as any).user.id).toBe(user.id);
  });

  it('signing in again reuses the same account', async () => {
    const a = await (await new Client().signIn('bob')).json();
    const b = await (await new Client().signIn('bob')).json();
    expect((a as any).user.id).toBe((b as any).user.id);
  });

  it('rejects bad tokens and unverified emails', async () => {
    const c = new Client();
    const bad = await c.req('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: 'forged-token-xxxxxxxxxxxxxxxx' }) });
    expect(bad.status).toBe(401);
    expect((await c.signIn('unverified')).status).toBe(403);
  });

  it('requires the CSRF header on writes', async () => {
    const res = await app().request('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'good:carolxxxxxxxxxxxxxxxxxxxx' }),
    });
    expect(res.status).toBe(403);
  });
});

describe('sessions', () => {
  it('/me without a session is 401', async () => {
    expect((await new Client().req('/api/me')).status).toBe(401);
  });

  it('refresh rotates the refresh token; the old one stops working', async () => {
    const c = new Client();
    await c.signIn('dave');
    const oldRt = c.jar.get('ttmm_rt')!;
    c.jar.delete('ttmm_at'); // simulate an expired access token
    expect((await c.req('/api/me')).status).toBe(401);

    expect((await c.req('/api/auth/refresh', { method: 'POST' })).status).toBe(200);
    expect(c.jar.get('ttmm_rt')).not.toBe(oldRt);
    expect((await c.req('/api/me')).status).toBe(200);

    // Another tab that refreshed at the same moment still gets in, and doesn't sign anyone out…
    const otherTab = new Client();
    otherTab.jar.set('ttmm_rt', oldRt);
    expect((await otherTab.req('/api/auth/refresh', { method: 'POST' })).status).toBe(200);
    expect(otherTab.jar.get('ttmm_rt')).toBe(oldRt); // no new refresh token for the old one
    expect((await otherTab.req('/api/me')).status).toBe(200);
    expect((await c.req('/api/auth/refresh', { method: 'POST' })).status).toBe(200);

    // …but a minute later the replaced token is dead.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    try {
      const late = new Client();
      late.jar.set('ttmm_rt', oldRt);
      expect((await late.req('/api/auth/refresh', { method: 'POST' })).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('logout ends the session', async () => {
    const c = new Client();
    await c.signIn('erin');
    const rt = c.jar.get('ttmm_rt')!;
    expect((await c.req('/api/auth/logout', { method: 'POST' })).status).toBe(200);
    expect(c.jar.has('ttmm_at')).toBe(false);
    const again = new Client();
    again.jar.set('ttmm_rt', rt);
    expect((await again.req('/api/auth/refresh', { method: 'POST' })).status).toBe(401);
  });
});

describe('profile', () => {
  it('saves a valid UPI ID (normalised) and rejects an invalid one', async () => {
    const c = new Client();
    await c.signIn('frank');
    const ok = await c.req('/api/me', { method: 'PATCH', body: JSON.stringify({ upiId: ' Frank@OKAXIS ', name: 'Frank K' }) });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as any).user).toMatchObject({ upiId: 'frank@okaxis', name: 'Frank K' });

    const bad = await c.req('/api/me', { method: 'PATCH', body: JSON.stringify({ upiId: 'not a upi' }) });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as any).error).toMatch(/UPI/);

    const cleared = await c.req('/api/me', { method: 'PATCH', body: JSON.stringify({ upiId: '' }) });
    expect(((await cleared.json()) as any).user.upiId).toBeNull();
  });

  it('a later Google sign-in keeps the name the user chose', async () => {
    const c = new Client();
    await c.signIn('gina');
    await c.req('/api/me', { method: 'PATCH', body: JSON.stringify({ name: 'Gini' }) });
    const again = await new Client().signIn('gina');
    expect(((await again.json()) as any).user.name).toBe('Gini');
  });

  it('deleting the account keeps group balances intact as an anonymous member', async () => {
    const c = new Client();
    const { user } = (await (await c.signIn('henry')).json()) as any;
    const g = crypto.randomUUID();
    const m = crypto.randomUUID();
    await ctx.db.insert(groupMembers).values({ id: m, groupId: g, userId: user.id, displayName: 'Henry', email: 'henry@gmail.com' });

    expect((await c.req('/api/me', { method: 'DELETE' })).status).toBe(200);
    expect(await ctx.db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
    expect(await ctx.db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
    const [member] = await ctx.db.select().from(groupMembers).where(eq(groupMembers.id, m));
    expect(member).toMatchObject({ userId: null, email: null, displayName: 'Former member', status: 'left', version: 2 });
  });
});
