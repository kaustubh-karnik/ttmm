import { uuidv7 } from '@ttmm/domain';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { GoogleVerifier } from '../src/auth/google';
import { expensePhotoData, expenseShares, groupMembers, groups } from '../src/db/schema';
import { EventHub } from '../src/sync/events';
import { pull } from '../src/sync/service';
import { testConfig, testDb } from './helpers';

let ctx: Awaited<ReturnType<typeof testDb>>;
const events = new EventHub();
const fakeGoogle: GoogleVerifier = async (credential) => {
  const sub = credential.slice(5);
  return { sub, email: `${sub}@gmail.com`, emailVerified: true, name: sub, picture: null };
};
const app = () => createApp({ config: testConfig, db: ctx.db, verifyGoogle: fakeGoogle, events });

class Client {
  jar = new Map<string, string>();
  userId = '';
  async req(path: string, init: RequestInit & { csrf?: boolean } = {}) {
    const headers = new Headers(init.headers);
    if (init.csrf !== false) headers.set('X-CSRF', '1');
    if (init.body) headers.set('Content-Type', 'application/json');
    headers.set('Cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const res = await app().request(path, { ...init, headers });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0]!.split('=');
      if (v) this.jar.set(k!, v);
    }
    return res;
  }
  static async signedIn(name: string) {
    const c = new Client();
    const res = await c.req('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: `good:${name}${'x'.repeat(20)}` }) });
    c.userId = ((await res.json()) as any).user.id;
    return c;
  }
  async push(ops: any[]) {
    const res = await this.req('/api/sync/push', { method: 'POST', body: JSON.stringify({ ops }) });
    expect(res.status).toBe(200);
    return (await res.json()) as any;
  }
  async pull(cursor = 0) {
    const res = await this.req(`/api/sync/pull?cursor=${cursor}`);
    expect(res.status).toBe(200);
    return (await res.json()) as any;
  }
}

const op = (entity: string, row: any, kind: 'upsert' | 'delete' = 'upsert', baseVersion = 0) => ({ opId: uuidv7(), entity, kind, baseVersion, row });

/** A trip with the creator and one placeholder friend. */
async function newTrip(c: Client, name = 'Goa trip') {
  const g = uuidv7();
  const me = uuidv7();
  const friend = uuidv7();
  const res = await c.push([
    op('groups', { id: g, groupId: g, name, type: 'trip', createdBy: c.userId }),
    op('group_members', { id: me, groupId: g, userId: c.userId, displayName: 'Me', role: 'owner' }),
    op('group_members', { id: friend, groupId: g, userId: null, displayName: 'Rohan', status: 'placeholder' }),
  ]);
  expect(res.rejected).toEqual([]);
  return { g, me, friend };
}

const lunch = (c: Client, t: { g: string; me: string; friend: string }, extra: any = {}) => ({
  id: uuidv7(),
  groupId: t.g,
  description: 'Hotel lunch',
  date: '2026-12-24',
  dayNumber: 3,
  amountMinor: 100001,
  mode: 'simple',
  splitType: 'equal',
  participantMemberIds: [t.me, t.friend],
  paidBy: { [t.me]: 100001 },
  createdBy: c.userId,
  ...extra,
});

let alice: Client;
let bob: Client;

beforeAll(async () => {
  ctx = await testDb();
  alice = await Client.signedIn('alice');
  bob = await Client.signedIn('bob');
});
afterAll(async () => {
  await ctx.close();
});

describe('sync push and pull', () => {
  it('creates a group, members and an expense offline-style in one push, and works out shares', async () => {
    const t = await newTrip(alice);
    const e = lunch(alice, t);
    const res = await alice.push([op('expenses', e)]);
    expect(res.applied).toHaveLength(1);
    expect(res.applied[0].version).toBe(1);

    const shares = await ctx.db.select().from(expenseShares).where(eq(expenseShares.expenseId, e.id));
    expect(shares.map((s) => s.owedMinor).sort()).toEqual([50000, 50001]);
    expect(shares.reduce((a, s) => a + s.paidMinor, 0)).toBe(100001);

    const p = await alice.pull(0);
    const entities = p.changes.map((c: any) => c.entity);
    expect(entities).toEqual(expect.arrayContaining(['groups', 'group_members', 'expenses', 'expense_shares']));
    const group = p.changes.find((c: any) => c.entity === 'groups' && c.row.id === t.g).row;
    expect(group.inviteCode).toMatch(/^[a-z0-9]{10}$/);
    expect(p.cursor).toBeGreaterThan(0);

    const again = await alice.pull(p.cursor);
    expect(again.changes).toEqual([]);
    expect(again.cursor).toBe(p.cursor);
  });

  it('keeps other people out', async () => {
    const t = await newTrip(alice, 'Private');
    const res = await bob.push([op('expenses', lunch(bob, t))]);
    expect(res.rejected[0].reason).toMatch(/not a member/);
    const p = await bob.pull(0);
    expect(p.changes.some((c: any) => c.row.groupId === t.g)).toBe(false);
  });

  it('refuses rows that are worked out by the server, or impersonate someone', async () => {
    const t = await newTrip(alice);
    const res = await alice.push([
      op('expense_shares', { id: uuidv7(), groupId: t.g, expenseId: uuidv7(), memberId: t.me, paidMinor: 1, owedMinor: 1 }),
      op('groups', { id: uuidv7(), groupId: uuidv7(), name: 'x', type: 'trip', createdBy: alice.userId }),
      op('group_members', { id: uuidv7(), groupId: t.g, userId: bob.userId, displayName: 'Bob' }),
      op('expenses', lunch(alice, t, { createdBy: bob.userId })),
    ]);
    expect(res.applied).toEqual([]);
    expect(res.rejected.map((r: any) => r.reason)).toEqual([
      expect.stringMatching(/worked out by the server/),
      expect.stringMatching(/own id/),
      expect.stringMatching(/your own account/),
      expect.stringMatching(/as yourself/),
    ]);
  });

  it('rejects expenses that don’t add up, but keeps the rest of the batch', async () => {
    const t = await newTrip(alice);
    const good = lunch(alice, t);
    const res = await alice.push([
      op('expenses', lunch(alice, t, { paidBy: { [t.me]: 5 } })),
      op('expenses', lunch(alice, t, { splitType: 'exact', splitValues: { [t.me]: 1, [t.friend]: 1 } })),
      op('expenses', lunch(alice, t, { participantMemberIds: [t.me, uuidv7()] })),
      op('expenses', good),
    ]);
    expect(res.rejected).toHaveLength(3);
    expect(res.applied).toHaveLength(1);
  });

  it('applies edits as last-write-wins and recomputes shares', async () => {
    const t = await newTrip(alice);
    const e = lunch(alice, t);
    await alice.push([op('expenses', e)]);
    const res = await alice.push([op('expenses', { ...e, amountMinor: 600, paidBy: { [t.friend]: 600 } }, 'upsert', 1)]);
    expect(res.applied[0].version).toBe(2);
    const shares = await ctx.db.select().from(expenseShares).where(eq(expenseShares.expenseId, e.id));
    const live = shares.filter((s) => !s.deleted);
    expect(live.find((s) => s.memberId === t.friend)).toMatchObject({ paidMinor: 600, owedMinor: 300 });
    expect(live.find((s) => s.memberId === t.me)).toMatchObject({ paidMinor: 0, owedMinor: 300 });
  });

  it('keeps deletes: a stale edit of a deleted expense gets the tombstone back', async () => {
    const t = await newTrip(alice);
    const e = lunch(alice, t);
    await alice.push([op('expenses', e)]);
    const del = await alice.push([op('expenses', { id: e.id, groupId: t.g }, 'delete', 1)]);
    expect(del.applied[0].version).toBe(2);
    const shares = await ctx.db.select().from(expenseShares).where(eq(expenseShares.expenseId, e.id));
    expect(shares.every((s) => s.deleted)).toBe(true);

    const stale = await alice.push([op('expenses', { ...e, description: 'Edited offline' }, 'upsert', 1)]);
    expect(stale.conflicts).toHaveLength(1);
    expect(stale.conflicts[0].row).toMatchObject({ id: e.id, deleted: true, description: 'Hotel lunch' });
  });

  it('splits an itemized bill from items pushed in the same batch, and warns when it doesn’t add up', async () => {
    const t = await newTrip(alice);
    const e = lunch(alice, t, { mode: 'itemized', splitType: null, amountMinor: 1120, paidBy: { [t.me]: 1120 }, chargesMinor: 120 });
    const pizza = { id: uuidv7(), groupId: t.g, expenseId: e.id, name: 'Pizza', qty: 1, unitMinor: 600, splitType: 'equal', position: 0 };
    const beer = { id: uuidv7(), groupId: t.g, expenseId: e.id, name: 'Beer', qty: 2, unitMinor: 200, splitType: 'equal', position: 1 };
    const split = (item: any, memberId: string) => op('expense_item_splits', { id: uuidv7(), groupId: t.g, itemId: item.id, expenseId: e.id, memberId });
    const res = await alice.push([op('expenses', e), op('expense_items', pizza), op('expense_items', beer), split(pizza, t.me), split(pizza, t.friend), split(beer, t.friend)]);
    expect(res.rejected).toEqual([]);
    expect(res.warnings).toEqual([]);
    const shares = (await ctx.db.select().from(expenseShares).where(eq(expenseShares.expenseId, e.id))).filter((s) => !s.deleted);
    // Pizza 300 each, beer 400 to friend, charges 60 each.
    expect(shares.find((s) => s.memberId === t.me)?.owedMinor).toBe(360);
    expect(shares.find((s) => s.memberId === t.friend)?.owedMinor).toBe(760);

    const bad = await alice.push([op('expenses', { ...e, amountMinor: 999, paidBy: { [t.me]: 999 } }, 'upsert', 1)]);
    expect(bad.applied).toHaveLength(1);
    expect(bad.warnings[0].reason).toMatch(/add up/);
  });

  it('sends the full history of a group the user joins later, and tells them when they’re removed', async () => {
    const t = await newTrip(alice, 'Flat');
    await alice.push([op('expenses', lunch(alice, t))]);

    await newTrip(bob, 'Bob’s own'); // gives Bob a cursor above Alice's rows
    const first = await bob.pull(0);
    expect(first.changes.some((c: any) => c.row.groupId === t.g)).toBe(false);

    // Joining (the invite flow comes in phase 5): Bob gets a member row in Alice's group.
    const bobMember = uuidv7();
    await ctx.db.insert(groupMembers).values({ id: bobMember, groupId: t.g, userId: bob.userId, displayName: 'Bob' });
    const joined = await bob.pull(first.cursor);
    const kinds = joined.changes.filter((c: any) => c.row.groupId === t.g).map((c: any) => c.entity);
    expect(kinds).toEqual(expect.arrayContaining(['groups', 'group_members', 'expenses', 'expense_shares']));

    await ctx.db.update(groupMembers).set({ deleted: true, seq: sql`nextval('sync_seq')` }).where(eq(groupMembers.id, bobMember));
    const removed = await bob.pull(joined.cursor);
    expect(removed.revokedGroupIds).toEqual([t.g]);
  });

  it('pages through large pulls without missing rows', async () => {
    const t = await newTrip(alice);
    await alice.push(Array.from({ length: 7 }, () => op('expenses', lunch(alice, t))));
    const all = await pull(ctx.db, alice.userId, 0, 10_000);
    let cursor = 0;
    const seen: string[] = [];
    for (let i = 0; i < 100; i++) {
      const page = await pull(ctx.db, alice.userId, cursor, 4);
      seen.push(...page.changes.map((c) => String(c.row.id)));
      cursor = page.cursor;
      if (!page.hasMore) break;
    }
    expect(seen).toEqual(all.changes.map((c) => String(c.row.id)));
  });

  it('signals other members’ open apps when something changes', async () => {
    const t = await newTrip(alice);
    const got: string[][] = [];
    const off = events.subscribe(alice.userId, (ids) => got.push(ids));
    await alice.push([op('expenses', lunch(alice, t))]);
    off();
    expect(got.at(-1)).toEqual([t.g]);
  });

  it('needs a session and the CSRF header', async () => {
    const anon = new Client();
    expect((await anon.req('/api/sync/pull')).status).toBe(401);
    expect((await alice.req('/api/sync/push', { method: 'POST', body: '{"ops":[]}', csrf: false })).status).toBe(403);
  });

  it('lets only the creator delete a group', async () => {
    const t = await newTrip(alice);
    await ctx.db.insert(groupMembers).values({ id: uuidv7(), groupId: t.g, userId: bob.userId, displayName: 'Bob' });
    const res = await bob.push([op('groups', { id: t.g, groupId: t.g }, 'delete', 1)]);
    expect(res.rejected[0].reason).toMatch(/only the person who created/);
    const ok = await alice.push([op('groups', { id: t.g, groupId: t.g }, 'delete', 1)]);
    expect(ok.applied).toHaveLength(1);
    const [g] = await ctx.db.select().from(groups).where(eq(groups.id, t.g));
    expect(g!.deleted).toBe(true);
  });

  it('joins a group by invite, as a placeholder person or as a new member', async () => {
    const t = await newTrip(alice, 'Invite test');
    const p = await alice.pull(0);
    const code = p.changes.find((c: any) => c.entity === 'groups' && c.row.id === t.g).row.inviteCode;

    expect((await bob.req('/api/groups/invite/nope-bad')).status).toBe(404);
    const preview = (await (await bob.req(`/api/groups/invite/${code}`)).json()) as any;
    expect(preview.group.name).toBe('Invite test');
    expect(preview.alreadyMember).toBe(false);
    expect(preview.members.find((m: any) => m.id === t.friend).placeholder).toBe(true);

    // Bob can't write before joining.
    expect((await bob.push([op('expenses', lunch(bob, t))])).rejected).toHaveLength(1);

    const join = await bob.req(`/api/groups/join/${code}`, { method: 'POST', body: JSON.stringify({ claimMemberId: t.friend }) });
    expect(join.status).toBe(200);
    expect(((await join.json()) as any).memberId).toBe(t.friend);
    // Joining again is harmless.
    const again = (await (await bob.req(`/api/groups/join/${code}`, { method: 'POST', body: '{}' })).json()) as any;
    expect(again.memberId).toBe(t.friend);

    const bp = await bob.pull(0);
    expect(bp.changes.some((c: any) => c.entity === 'groups' && c.row.id === t.g)).toBe(true);
    expect((await bob.push([op('expenses', lunch(bob, t))])).applied).toHaveLength(1);

    // A third person can't claim the same placeholder.
    const carol = await Client.signedIn('carol');
    const taken = await carol.req(`/api/groups/join/${code}`, { method: 'POST', body: JSON.stringify({ claimMemberId: t.friend }) });
    expect(taken.status).toBe(409);
    const asSelf = (await (await carol.req(`/api/groups/join/${code}`, { method: 'POST', body: '{}' })).json()) as any;
    expect(asSelf.memberId).not.toBe(t.friend);
  });

  it('keeps each member’s UPI ID in step with their own profile, so nobody can redirect payments', async () => {
    const dave = await Client.signedIn('dave');
    const t = await newTrip(dave, 'UPI test');
    const memberUpi = async (c: Client, id: string) =>
      (await c.pull(0)).changes.filter((x: any) => x.entity === 'group_members' && x.row.id === id).at(-1)?.row.upiId;

    // Setting my UPI ID reaches my member row in every group.
    const res = await dave.req('/api/me', { method: 'PATCH', body: JSON.stringify({ upiId: ' Dave@OKAXIS ' }) });
    expect(res.status).toBe(200);
    expect(await memberUpi(dave, t.me)).toBe('dave@okaxis');

    // A placeholder's UPI ID can be typed in by the group…
    const pull = await dave.pull(0);
    const friend = pull.changes.filter((x: any) => x.entity === 'group_members' && x.row.id === t.friend).at(-1).row;
    expect((await dave.push([op('group_members', { ...friend, upiId: 'rohan@ybl' }, 'upsert', friend.version)])).applied).toHaveLength(1);
    expect(await memberUpi(dave, t.friend)).toBe('rohan@ybl');
    expect((await dave.push([op('group_members', { ...friend, upiId: 'not a upi' }, 'upsert', friend.version + 1)])).rejected).toHaveLength(1);

    // …but a signed-up member's can't be changed by anyone else.
    const mine = (await dave.pull(0)).changes.filter((x: any) => x.entity === 'group_members' && x.row.id === t.me).at(-1).row;
    await dave.push([op('group_members', { ...mine, upiId: 'thief@ybl' }, 'upsert', mine.version)]);
    expect(await memberUpi(dave, t.me)).toBe('dave@okaxis');
  });
});

describe('bill photos', () => {
  // Smallest valid-looking files: the server checks the first bytes, not the Content-Type.
  const webp = () => new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 '), ...new Array(200).fill(7)]);
  const upload = (c: Client, t: { g: string }, expenseId: string, id = uuidv7(), body: Uint8Array = webp()) =>
    c.req(`/api/photos/${id}?groupId=${t.g}&expenseId=${expenseId}`, { method: 'PUT', body: body as unknown as BodyInit, headers: { 'X-Photo-Width': '1200', 'X-Photo-Height': '1600' } });

  it('stores a photo with its bill, shows it to the group only, and erases it with the bill', async () => {
    const t = await newTrip(alice, 'Photo trip');
    const e = lunch(alice, t);

    // Uploaded before the expense has synced: try again later.
    const early = await upload(alice, t, e.id);
    expect(early.status).toBe(409);

    await alice.push([op('expenses', e)]);
    const id = uuidv7();
    expect((await upload(alice, t, e.id, id)).status).toBe(201);
    expect((await upload(alice, t, e.id, id)).status).toBe(200); // a retry is harmless

    // Everyone in the group gets the details through sync, never the image itself.
    const row = (await alice.pull(0)).changes.find((c: any) => c.entity === 'expense_photos' && c.row.id === id)?.row;
    expect(row).toMatchObject({ expenseId: e.id, mime: 'image/webp', width: 1200, height: 1600, createdBy: alice.userId });
    expect(row.data).toBeUndefined();

    const img = await alice.req(`/api/photos/${id}`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');
    expect(img.headers.get('cache-control')).toContain('private');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(webp());

    // Outsiders can't see or add photos.
    expect((await bob.req(`/api/photos/${id}`)).status).toBe(404);
    expect((await upload(bob, t, e.id)).status).toBe(403);

    // Not an image, or too many.
    expect((await upload(alice, t, e.id, uuidv7(), new Uint8Array(Buffer.from('<script>alert(1)</script>')))).status).toBe(415);
    for (let i = 0; i < 3; i++) expect((await upload(alice, t, e.id)).status).toBe(201);
    expect((await upload(alice, t, e.id)).status).toBe(409);

    // Deleting the expense deletes the images for good.
    await alice.push([op('expenses', { id: e.id, groupId: t.g }, 'delete')]);
    expect((await alice.req(`/api/photos/${id}`)).status).toBe(404);
    expect((await ctx.db.select().from(expensePhotoData)).length).toBe(0);
    const tomb = (await alice.pull(0)).changes.filter((c: any) => c.entity === 'expense_photos' && c.row.id === id).at(-1)?.row;
    expect(tomb.deleted).toBe(true);
  });

  it('lets a member remove one photo, and refuses photos pushed through sync', async () => {
    const t = await newTrip(alice, 'Photo trip 2');
    const e = lunch(alice, t);
    await alice.push([op('expenses', e)]);
    const id = uuidv7();
    await upload(alice, t, e.id, id);
    expect((await alice.req(`/api/photos/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await alice.req(`/api/photos/${id}`)).status).toBe(404);

    const pushed = await alice.push([
      op('expense_photos', { id: uuidv7(), groupId: t.g, expenseId: e.id, mime: 'image/webp', bytes: 10, width: 1, height: 1, createdBy: alice.userId }),
    ]);
    expect(pushed.rejected).toHaveLength(1);
  });
});
