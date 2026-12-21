import { schemas } from '@ttmm/domain';

const { PHOTO_LIMITS } = schemas;
import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireAuth, type AuthEnv } from '../auth/middleware';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { expensePhotoData, expensePhotos, expenses, groups } from '../db/schema';
import type { EventHub } from '../sync/events';
import { memberUserIds, readableGroupIds, removePhotos, writableGroupIds } from '../sync/service';

export interface PhotoDeps {
  config: Config;
  db: Db;
  events: EventHub;
}

type Mime = (typeof schemas.photoMimeTypes)[number];

/** What the file really is, from its first bytes. The Content-Type header is never trusted. */
export function sniffImage(b: Uint8Array): Mime | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const side = (v: string | undefined) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= PHOTO_LIMITS.maxSide ? n : null;
};

/**
 * Bill photos, stored in PostgreSQL.
 *   PUT    /:id?groupId=&expenseId=   upload (raw image body; idempotent, so retries after a lost reply are safe)
 *   GET    /:id                       the image, for members of its group
 *   DELETE /:id                       remove it for everyone
 */
export function photoRoutes({ config, db, events }: PhotoDeps) {
  const r = new Hono<AuthEnv>();
  r.use('*', requireAuth(config.JWT_SECRET));

  r.put(
    '/:id',
    bodyLimit({ maxSize: PHOTO_LIMITS.maxBytes, onError: (c) => c.json({ error: 'That photo is too large' }, 413) }),
    async (c) => {
      const id = c.req.param('id');
      const groupId = c.req.query('groupId') ?? '';
      const expenseId = c.req.query('expenseId') ?? '';
      const width = side(c.req.header('X-Photo-Width'));
      const height = side(c.req.header('X-Photo-Height'));
      if (![id, groupId, expenseId].every((v) => uuid.test(v)) || !width || !height) return c.json({ error: 'bad_request' }, 400);

      const userId = c.get('userId');
      if (!(await writableGroupIds(db, userId)).has(groupId)) return c.json({ error: 'not a member of this group' }, 403);

      const data = new Uint8Array(await c.req.arrayBuffer());
      if (data.length === 0 || data.length > PHOTO_LIMITS.maxBytes) return c.json({ error: 'That photo is too large' }, 413);
      const mime = sniffImage(data);
      if (!mime) return c.json({ error: 'Only JPEG, PNG or WebP photos' }, 415);

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(expensePhotos).where(eq(expensePhotos.id, id)).limit(1);
        if (existing) {
          if (existing.groupId !== groupId || existing.expenseId !== expenseId) return { status: 409 as const, error: 'photo id already used' };
          return { status: existing.deleted ? (410 as const) : (200 as const) };
        }
        const [e] = await tx.select({ groupId: expenses.groupId, deleted: expenses.deleted }).from(expenses).where(eq(expenses.id, expenseId)).limit(1);
        // The expense syncs first; if it hasn't arrived yet the device tries again later.
        if (!e) return { status: 409 as const, error: 'expense_not_synced' };
        if (e.groupId !== groupId) return { status: 409 as const, error: 'expense not in this group' };
        if (e.deleted) return { status: 410 as const };
        const [{ n }] = (await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(expensePhotos)
          .where(and(eq(expensePhotos.expenseId, expenseId), eq(expensePhotos.deleted, false)))) as [{ n: number }];
        if (n >= PHOTO_LIMITS.perExpense) return { status: 409 as const, error: `An expense can have ${PHOTO_LIMITS.perExpense} photos` };
        await tx.insert(expensePhotos).values({ id, groupId, expenseId, mime, bytes: data.length, width, height, createdBy: userId });
        await tx.insert(expensePhotoData).values({ photoId: id, data });
        return { status: 201 as const };
      });

      if (result.status === 201) events.notify(await memberUserIds(db, [groupId]), [groupId]);
      if (result.status >= 400) return c.json({ error: result.error ?? 'gone' }, result.status);
      return c.json({ ok: true }, result.status);
    },
  );

  r.get('/:id', async (c) => {
    const id = c.req.param('id');
    if (!uuid.test(id)) return c.json({ error: 'not_found' }, 404);
    const [p] = await db
      .select({ groupId: expensePhotos.groupId, mime: expensePhotos.mime, data: expensePhotoData.data })
      .from(expensePhotos)
      .innerJoin(expensePhotoData, eq(expensePhotoData.photoId, expensePhotos.id))
      .innerJoin(groups, eq(groups.id, expensePhotos.groupId))
      .where(and(eq(expensePhotos.id, id), eq(expensePhotos.deleted, false), eq(groups.deleted, false)))
      .limit(1);
    // Same answer for "doesn't exist" and "not yours", so ids can't be probed.
    if (!p || !(await readableGroupIds(db, c.get('userId'))).includes(p.groupId)) return c.json({ error: 'not_found' }, 404);
    return c.body(Buffer.from(p.data), 200, {
      'Content-Type': p.mime,
      // A photo never changes once uploaded. "private": shared caches must not keep it.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
    });
  });

  r.delete('/:id', async (c) => {
    const id = c.req.param('id');
    if (!uuid.test(id)) return c.json({ error: 'not_found' }, 404);
    const [p] = await db.select({ groupId: expensePhotos.groupId }).from(expensePhotos).where(eq(expensePhotos.id, id)).limit(1);
    if (!p) return c.json({ ok: true }); // never uploaded: nothing to do
    if (!(await writableGroupIds(db, c.get('userId'))).has(p.groupId)) return c.json({ error: 'not a member of this group' }, 403);
    const removed = await db.transaction((tx) => removePhotos(tx, { photoId: id }));
    if (removed) events.notify(await memberUserIds(db, [p.groupId]), [p.groupId]);
    return c.json({ ok: true });
  });

  return r;
}
