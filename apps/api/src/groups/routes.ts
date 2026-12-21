import { schemas } from '@ttmm/domain';
import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, type AuthEnv } from '../auth/middleware';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { groupMembers, groups, users } from '../db/schema';
import type { EventHub } from '../sync/events';
import { memberUserIds, SYNC_LOCK } from '../sync/service';

export interface GroupDeps {
  config: Config;
  db: Db;
  events: EventHub;
}

const codeParam = z.string().regex(/^[a-z0-9]{6,20}$/);
const joinBody = z.object({ claimMemberId: schemas.id.nullable().optional() });

/**
 * Invites. Joining is the one change that can't go through sync: until you're a member,
 * you can't write to the group. GET shows what you're joining; POST joins, optionally as
 * one of the placeholder people the group already added by name ("I'm Rohan").
 */
export function groupRoutes({ config, db, events }: GroupDeps) {
  const r = new Hono<AuthEnv>();
  r.use('*', requireAuth(config.JWT_SECRET));

  const findGroup = async (code: string) => {
    const [g] = await db
      .select()
      .from(groups)
      .where(and(eq(groups.inviteCode, code), eq(groups.deleted, false)))
      .limit(1);
    return g;
  };

  r.get('/invite/:code', async (c) => {
    const code = codeParam.safeParse(c.req.param('code'));
    const g = code.success ? await findGroup(code.data) : undefined;
    if (!g) return c.json({ error: 'This invite link doesn’t work any more. Ask for a new one.' }, 404);
    const members = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.deleted, false)));
    const userId = c.get('userId');
    return c.json({
      group: { id: g.id, name: g.name, emoji: g.emoji, type: g.type, startDate: g.startDate, endDate: g.endDate },
      members: members.filter((m) => m.status !== 'left').map((m) => ({ id: m.id, displayName: m.displayName, placeholder: m.userId === null })),
      alreadyMember: members.some((m) => m.userId === userId),
    });
  });

  r.post('/join/:code', async (c) => {
    const code = codeParam.safeParse(c.req.param('code'));
    const body = joinBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: 'Invalid request' }, 400);
    const g = code.success ? await findGroup(code.data) : undefined;
    if (!g) return c.json({ error: 'This invite link doesn’t work any more. Ask for a new one.' }, 404);
    const userId = c.get('userId');

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${SYNC_LOCK})`);
      const members = await tx
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.deleted, false)));
      const mine = members.find((m) => m.userId === userId);
      if (mine) return { memberId: mine.id };

      const [me] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      const claim = body.data.claimMemberId;
      if (claim) {
        const target = members.find((m) => m.id === claim);
        if (!target || target.userId !== null) return { error: 'Someone has already joined as that person. Pick another, or join as yourself.' };
        await tx
          .update(groupMembers)
          .set({
            userId,
            status: 'active',
            email: me?.email ?? target.email,
            upiId: me?.upiId ?? null,
            version: sql`${groupMembers.version} + 1`,
            seq: sql`nextval('sync_seq')`,
            updatedAt: new Date(),
          })
          .where(eq(groupMembers.id, claim));
        return { memberId: claim };
      }
      const id = crypto.randomUUID();
      await tx.insert(groupMembers).values({ id, groupId: g.id, userId, displayName: me?.name ?? 'New member', email: me?.email ?? null, upiId: me?.upiId ?? null });
      return { memberId: id };
    });

    if ('error' in result) return c.json({ error: result.error }, 409);
    events.notify(await memberUserIds(db, [g.id]), [g.id]);
    return c.json({ groupId: g.id, memberId: result.memberId });
  });

  return r;
}
