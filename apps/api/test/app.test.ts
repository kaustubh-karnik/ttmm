import { computeExpenseShares } from '@ttmm/domain';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { expenses, expenseShares, groupMembers, groups } from '../src/db/schema';
import { testConfig, testDb } from './helpers';

let ctx: Awaited<ReturnType<typeof testDb>>;

beforeAll(async () => {
  ctx = await testDb();
});
afterAll(async () => {
  await ctx.close();
});

describe('API skeleton', () => {
  it('reports healthy when the database is reachable', async () => {
    const app = createApp({ config: testConfig, db: ctx.db });
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: 'up' });
  });

  it('sets secure headers', async () => {
    const app = createApp({ config: testConfig, db: ctx.db });
    const res = await app.request('/api/version');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const csp = res.headers.get('content-security-policy') ?? '';
    // Profile photos: shown by the page (img-src) and fetched by the service worker (connect-src).
    expect(csp).toMatch(/img-src [^;]*https:\/\/\*\.googleusercontent\.com/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/\*\.googleusercontent\.com/);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('refuses oversized request bodies', async () => {
    const app = createApp({ config: testConfig, db: ctx.db });
    const res = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'X-CSRF': '1', 'Content-Type': 'application/json', 'Content-Length': String(3 * 1024 * 1024) },
      body: 'x'.repeat(3 * 1024 * 1024),
    });
    expect(res.status).toBe(413);
  });

  it('rate-limits by the real client IP, which a client can’t fake with X-Forwarded-For', async () => {
    const app = createApp({ config: { ...testConfig, TRUST_PROXY_HOPS: 1 }, db: ctx.db });
    // Behind one proxy: the proxy appends the real address last; the client's own entries are ignored.
    const hit = (fake: string) => app.request('/api/auth/config', { headers: { 'X-CSRF': '1', 'X-Forwarded-For': `${fake}, 203.0.113.9` } });
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) codes.push((await hit(`10.0.0.${i}`)).status);
    expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
    expect(codes[30]).toBe(429);
  });
});

describe('schema', () => {
  it('stores a trip expense and its shares, stamping increasing sync seq numbers', async () => {
    const g = crypto.randomUUID();
    const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const e = crypto.randomUUID();

    await ctx.db.insert(groups).values({
      id: g,
      groupId: g,
      name: 'Goa Trip',
      type: 'trip',
      startDate: '2026-12-22',
      endDate: '2026-12-26',
      inviteCode: 'GOA123',
      createdBy: a,
    });
    await ctx.db.insert(groupMembers).values(
      [a, b, c].map((id, i) => ({ id, groupId: g, userId: null, displayName: `Friend ${i}`, status: 'placeholder' as const })),
    );

    const expense = {
      amountMinor: 90000,
      mode: 'simple' as const,
      splitType: 'equal' as const,
      splitValues: {},
      participantMemberIds: [a, b],
      paidBy: { [a]: 90000 },
      chargesMinor: 0,
      tipMinor: 0,
      discountMinor: 0,
      restMinor: 0,
      restMemberIds: [],
    };
    await ctx.db.insert(expenses).values({ id: e, groupId: g, description: 'Hotel lunch', dayNumber: 3, date: '2026-12-24', createdBy: a, ...expense });
    const shares = computeExpenseShares(expense);
    await ctx.db.insert(expenseShares).values(shares.map((s) => ({ id: crypto.randomUUID(), groupId: g, expenseId: e, ...s })));

    const stored = await ctx.db.select().from(expenseShares).where(eq(expenseShares.expenseId, e));
    expect(stored.map((s) => s.owedMinor).sort()).toEqual([45000, 45000]);
    expect(stored.every((s) => s.memberId !== c)).toBe(true); // Friend 2 wasn't at lunch

    const [row] = await ctx.db.select().from(expenses).where(eq(expenses.id, e));
    expect(row!.participantMemberIds).toEqual([a, b]);
    const [grp] = await ctx.db.select().from(groups).where(eq(groups.id, g));
    expect(row!.seq).toBeGreaterThan(grp!.seq);
  });
});
