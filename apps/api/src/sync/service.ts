import { billItemsFromRows, computeExpenseShares, DomainError, schemas, shareId, validatePayers } from '@ttmm/domain';
import { and, asc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client';
import { expenseItems, expenseItemSplits, expenses, expenseShares, expensePhotoData, expensePhotos, groupMembers, groups, syncedTables, users } from '../db/schema';

type EntityName = schemas.EntityName;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Exec = Db | Tx;
// Drizzle's per-table types don't unify; the sync layer treats tables generically.
type AnyTable = any;
type Row = Record<string, any>;

/** An op the server refuses; the device drops it and shows why. */
class Rejected extends Error {}
const reject = (reason: string): never => {
  throw new Rejected(reason);
};

/** Serialises writers so `seq` values commit in order and pulls never skip a row. */
export const SYNC_LOCK = 74_610_001;

const SERVER_FIELDS = ['version', 'seq', 'createdAt', 'updatedAt', 'deleted'] as const;
const deleteRow = z.object({ id: schemas.id, groupId: schemas.id });

function inviteCode() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return [...randomBytes(10)].map((b) => alphabet[b % alphabet.length]).join('');
}

/** Groups the user may write to: groups they're a member of, plus groups they created (bootstrap). */
export async function writableGroupIds(db: Exec, userId: string): Promise<Set<string>> {
  const member = await db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, userId), eq(groupMembers.deleted, false), eq(groups.deleted, false)));
  const created = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.createdBy, userId), eq(groups.deleted, false)));
  return new Set([...member, ...created].map((r) => r.id));
}

/** Group ids whose data the user can read. */
export async function readableGroupIds(db: Exec, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, userId), eq(groupMembers.deleted, false)));
  return [...new Set(rows.map((r) => r.id))];
}

async function findById(db: Exec, table: AnyTable, id: string): Promise<Row | undefined> {
  const [row] = await db.select().from(table).where(eq(table.id, id)).limit(1);
  return row;
}

async function memberIdsOf(db: Exec, groupId: string): Promise<Set<string>> {
  const rows = await db.select({ id: groupMembers.id }).from(groupMembers).where(eq(groupMembers.groupId, groupId));
  return new Set(rows.map((r) => r.id));
}

function stripServerFields(row: Row) {
  const out = { ...row };
  for (const f of SERVER_FIELDS) delete out[f];
  return out;
}

export interface PushOutcome extends schemas.PushResult {
  /** Groups whose data changed: their members get a live "changed" event. */
  touchedGroupIds: string[];
}

interface OpContext {
  userId: string;
  writable: Set<string>;
  touchedExpenses: Set<string>;
  touchedGroups: Set<string>;
}

/**
 * Applies a device's queued changes. Each op runs in its own savepoint, so one bad op
 * is rejected without losing the rest. Conflict rule: last write wins on whole rows,
 * except that a deleted row stays deleted (the device gets the tombstone back).
 */
export async function push(db: Db, userId: string, ops: schemas.SyncOp[]): Promise<PushOutcome> {
  const result: PushOutcome = { applied: [], conflicts: [], rejected: [], warnings: [], touchedGroupIds: [] };

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SYNC_LOCK})`);
    const ctx: OpContext = {
      userId,
      writable: await writableGroupIds(tx, userId),
      touchedExpenses: new Set(),
      touchedGroups: new Set(),
    };

    for (const op of ops) {
      try {
        await tx.transaction(async (sp) => {
          const outcome = await applyOp(sp, op, ctx);
          if (outcome.kind === 'applied') result.applied.push({ opId: op.opId, version: outcome.version, seq: outcome.seq });
          else result.conflicts.push({ opId: op.opId, entity: op.entity, row: outcome.row });
        });
      } catch (e) {
        if (e instanceof Rejected) result.rejected.push({ opId: op.opId, reason: e.message });
        else if (e instanceof z.ZodError) result.rejected.push({ opId: op.opId, reason: `invalid: ${e.issues[0]?.path.join('.')} ${e.issues[0]?.message}` });
        else if (e instanceof DomainError) result.rejected.push({ opId: op.opId, reason: e.message });
        else throw e;
      }
    }

    for (const expenseId of ctx.touchedExpenses) {
      const warning = await recomputeShares(tx, expenseId);
      if (warning) result.warnings.push({ expenseId, reason: warning });
    }
    result.touchedGroupIds = [...ctx.touchedGroups];
  });

  return result;
}

type OpOutcome = { kind: 'applied'; version: number; seq: number } | { kind: 'conflict'; row: Row };

async function applyOp(tx: Tx, op: schemas.SyncOp, ctx: OpContext): Promise<OpOutcome> {
  if (schemas.serverManagedEntities.includes(op.entity)) reject(`${op.entity} are worked out by the server`);
  const table: AnyTable = syncedTables[op.entity];
  const isDelete = op.kind === 'delete';
  const row: Row = isDelete ? deleteRow.parse(op.row) : schemas.entitySchemas[op.entity].parse(op.row);
  const existing = await findById(tx, table, row.id);
  const groupId: string = existing?.groupId ?? row.groupId;

  if (existing && existing.groupId !== row.groupId) reject('rows can’t move between groups');

  // ── Authorisation ──
  if (op.entity === 'groups') {
    if (row.groupId !== row.id) reject('a group’s groupId must be its own id');
    if (!existing) {
      if (isDelete) return { kind: 'applied', version: 0, seq: 0 };
      if (row.createdBy !== ctx.userId) reject('you can only create groups as yourself');
      ctx.writable.add(row.id);
    } else {
      if (!ctx.writable.has(groupId)) reject('not a member of this group');
      if (isDelete && existing.createdBy !== ctx.userId) reject('only the person who created a group can delete it');
    }
  } else if (!ctx.writable.has(groupId)) {
    reject('not a member of this group');
  }

  if (existing?.deleted) {
    // Delete wins: hand the tombstone back so the device stops showing the row.
    return isDelete ? { kind: 'applied', version: existing.version, seq: existing.seq } : { kind: 'conflict', row: serialize(existing) };
  }

  if (isDelete) {
    if (!existing) return { kind: 'applied', version: 0, seq: 0 };
    if (op.entity === 'comments' && existing.userId !== ctx.userId) reject('you can only delete your own comments');
    const [r] = await tx
      .update(table)
      .set({ deleted: true, version: sql`${table.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
      .where(eq(table.id, row.id))
      .returning({ version: table.version, seq: table.seq });
    if (op.entity === 'expenses') {
      await tombstoneShares(tx, row.id);
      await removePhotos(tx, { expenseId: row.id });
    }
    // A deleted group takes its bill photos with it: the images are erased, not just hidden.
    if (op.entity === 'groups') await removePhotos(tx, { groupId: row.id });
    if (op.entity === 'expense_items' || op.entity === 'expense_item_splits') ctx.touchedExpenses.add(existing.expenseId);
    ctx.touchedGroups.add(groupId);
    return { kind: 'applied', version: r!.version, seq: r!.seq };
  }

  const data = await validateEntity(tx, op.entity, row, existing, ctx, groupId);

  let r: { version: number; seq: number } | undefined;
  if (existing) {
    [r] = await tx
      .update(table)
      .set({ ...data, version: sql`${table.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
      .where(eq(table.id, row.id))
      .returning({ version: table.version, seq: table.seq });
  } else {
    [r] = await tx.insert(table).values({ ...data, version: 1 }).returning({ version: table.version, seq: table.seq });
  }
  ctx.touchedGroups.add(groupId);
  return { kind: 'applied', version: r!.version, seq: r!.seq };
}

/** Per-entity rules. Returns the columns to write. */
async function validateEntity(tx: Tx, entity: EntityName, row: Row, existing: Row | undefined, ctx: OpContext, groupId: string): Promise<Row> {
  const data = stripServerFields(row);
  const needMembers = async (ids: Iterable<string>) => {
    const members = await memberIdsOf(tx, groupId);
    for (const id of ids) if (!members.has(id)) reject('someone in this change isn’t in the group');
  };
  const needExpense = async (expenseId: string) => {
    const e = await findById(tx, expenses, expenseId);
    if (!e || e.groupId !== groupId) reject('expense not found in this group');
  };

  switch (entity) {
    case 'groups':
      if (existing) {
        data.createdBy = existing.createdBy;
      } else {
        data.inviteCode = inviteCode();
      }
      return data;

    case 'group_members': {
      const before = existing?.userId ?? null;
      if (data.userId !== null && data.userId !== before && data.userId !== ctx.userId) {
        reject('members can only be linked to your own account (others join with the invite link)');
      }
      // A signed-up member's UPI ID always comes from their own profile, so nobody can redirect their payments.
      if (data.userId !== null) {
        const [u] = await tx.select({ upiId: users.upiId }).from(users).where(eq(users.id, data.userId)).limit(1);
        data.upiId = u?.upiId ?? null;
      }
      return data;
    }

    case 'expenses': {
      if (existing) data.createdBy = existing.createdBy;
      else if (data.createdBy !== ctx.userId) reject('you can only add expenses as yourself');
      await needMembers([...data.participantMemberIds, ...Object.keys(data.paidBy), ...data.restMemberIds]);
      validatePayers(data.amountMinor, data.paidBy);
      if (data.mode === 'simple') computeExpenseShares(data as schemas.ExpenseRow); // throws DomainError → rejected
      ctx.touchedExpenses.add(data.id);
      return data;
    }

    case 'expense_items':
      await needExpense(data.expenseId);
      ctx.touchedExpenses.add(data.expenseId);
      return data;

    case 'expense_item_splits': {
      await needExpense(data.expenseId);
      const item = await findById(tx, expenseItems, data.itemId);
      if (!item || item.expenseId !== data.expenseId) reject('item not found on this expense');
      await needMembers([data.memberId]);
      ctx.touchedExpenses.add(data.expenseId);
      return data;
    }

    case 'settlements':
      if (existing) data.createdBy = existing.createdBy;
      else if (data.createdBy !== ctx.userId) reject('you can only record payments as yourself');
      if (data.fromMemberId === data.toMemberId) reject('a payment needs two different people');
      await needMembers([data.fromMemberId, data.toMemberId]);
      return data;

    case 'comments':
      if (data.userId !== ctx.userId) reject('you can only comment as yourself');
      if (existing && existing.userId !== ctx.userId) reject('you can only edit your own comments');
      await needExpense(data.expenseId);
      return data;

    case 'activity':
      if (data.actorId !== ctx.userId) reject('activity must be your own');
      return data;

    default:
      return reject(`${entity} can’t be written`);
  }
}

async function tombstoneShares(tx: Tx, expenseId: string) {
  await tx
    .update(expenseShares)
    .set({ deleted: true, version: sql`${expenseShares.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
    .where(and(eq(expenseShares.expenseId, expenseId), eq(expenseShares.deleted, false)));
}

/**
 * Works out `expense_shares` from the expense, its items and their splits, using the same
 * domain code as the app. Returns a reason if the bill doesn't add up yet (shares are left as they were).
 */
async function recomputeShares(tx: Tx, expenseId: string): Promise<string | null> {
  const e = await findById(tx, expenses, expenseId);
  if (!e || e.deleted) return null;
  let computed;
  try {
    const items = e.mode === 'itemized' ? await tx.select().from(expenseItems).where(eq(expenseItems.expenseId, expenseId)) : [];
    const splits = e.mode === 'itemized' ? await tx.select().from(expenseItemSplits).where(eq(expenseItemSplits.expenseId, expenseId)) : [];
    computed = computeExpenseShares(e as unknown as schemas.ExpenseRow, billItemsFromRows(items, splits));
  } catch (err) {
    if (err instanceof DomainError) return err.message;
    throw err;
  }

  const current = await tx.select().from(expenseShares).where(eq(expenseShares.expenseId, expenseId));
  const byMember = new Map(current.map((s) => [s.memberId, s]));
  for (const s of computed) {
    const cur = byMember.get(s.memberId);
    byMember.delete(s.memberId);
    if (cur && !cur.deleted && cur.paidMinor === s.paidMinor && cur.owedMinor === s.owedMinor) continue;
    if (cur) {
      await tx
        .update(expenseShares)
        .set({ paidMinor: s.paidMinor, owedMinor: s.owedMinor, deleted: false, version: sql`${expenseShares.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
        .where(eq(expenseShares.id, cur.id));
    } else {
      await tx.insert(expenseShares).values({ id: shareId(expenseId, s.memberId), groupId: e.groupId, expenseId, memberId: s.memberId, paidMinor: s.paidMinor, owedMinor: s.owedMinor });
    }
  }
  for (const stale of byMember.values()) {
    if (stale.deleted) continue;
    await tx
      .update(expenseShares)
      .set({ deleted: true, version: sql`${expenseShares.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
      .where(eq(expenseShares.id, stale.id));
  }
  return null;
}


/**
 * Removes bill photos: their details become tombstones (so every device drops them) and the
 * images themselves are deleted for good.
 */
export async function removePhotos(tx: Exec, where: { expenseId?: string; groupId?: string; photoId?: string }) {
  const match = where.photoId
    ? eq(expensePhotos.id, where.photoId)
    : where.expenseId
      ? eq(expensePhotos.expenseId, where.expenseId)
      : eq(expensePhotos.groupId, where.groupId!);
  const gone = await tx
    .update(expensePhotos)
    .set({ deleted: true, version: sql`${expensePhotos.version} + 1`, seq: sql`nextval('sync_seq')`, updatedAt: sql`now()` })
    .where(and(match, eq(expensePhotos.deleted, false)))
    .returning({ id: expensePhotos.id });
  if (gone.length) await tx.delete(expensePhotoData).where(inArray(expensePhotoData.photoId, gone.map((g) => g.id)));
  return gone.length;
}

// ───────────────────────────── Pull ─────────────────────────────

const ENTITIES = schemas.entityNames;

/**
 * Everything that changed in the user's groups after `cursor`, oldest first, in pages.
 * When the user joined a group after `cursor`, that group's full history comes along too.
 */
export async function pull(db: Db, userId: string, cursor: number, limit = 500): Promise<schemas.PullResponse> {
  const groupIds = await readableGroupIds(db, userId);

  // Groups the user was removed from since the cursor.
  const revoked = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, userId), eq(groupMembers.deleted, true), gt(groupMembers.seq, cursor)));
  const revokedGroupIds = [...new Set(revoked.map((r) => r.groupId))].filter((g) => !groupIds.includes(g));

  if (groupIds.length === 0) return { cursor, hasMore: false, changes: [], revokedGroupIds };

  const changes: { entity: EntityName; row: Row; seq: number }[] = [];

  // Snapshot of groups joined after the cursor (their older rows are below the cursor).
  if (cursor > 0) {
    const joined = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(and(eq(groupMembers.userId, userId), eq(groupMembers.deleted, false), gt(groupMembers.seq, cursor), inArray(groupMembers.groupId, groupIds)));
    const joinedIds = [...new Set(joined.map((r) => r.groupId))];
    if (joinedIds.length) {
      for (const entity of ENTITIES) {
        const t: AnyTable = syncedTables[entity];
        const rows: Row[] = await db.select().from(t).where(and(inArray(t.groupId, joinedIds), lte(t.seq, cursor)));
        for (const row of rows) changes.push({ entity, row, seq: row.seq });
      }
    }
  }

  const page: { entity: EntityName; row: Row; seq: number }[] = [];
  for (const entity of ENTITIES) {
    const t: AnyTable = syncedTables[entity];
    const rows: Row[] = await db
      .select()
      .from(t)
      .where(and(inArray(t.groupId, groupIds), gt(t.seq, cursor)))
      .orderBy(asc(t.seq))
      .limit(limit + 1);
    for (const row of rows) page.push({ entity, row, seq: row.seq });
  }
  page.sort((a, b) => a.seq - b.seq);
  const hasMore = page.length > limit;
  const taken = page.slice(0, limit);
  const nextCursor = taken.length ? taken[taken.length - 1]!.seq : cursor;

  return {
    cursor: nextCursor,
    hasMore,
    changes: [...changes, ...taken].map(({ entity, row }) => ({ entity, row: serialize(row) })),
    revokedGroupIds,
  };
}

function serialize(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) out[k] = v instanceof Date ? v.toISOString() : v;
  return out;
}

/** User ids of everyone in these groups (for live change events). */
export async function memberUserIds(db: Db, groupIds: string[]): Promise<string[]> {
  if (!groupIds.length) return [];
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(and(inArray(groupMembers.groupId, groupIds), eq(groupMembers.deleted, false)));
  return [...new Set(rows.map((r) => r.userId).filter((u): u is string => !!u))];
}
