import { billItemsFromRows, computeExpenseShares, schemas, shareId, uuidv7 } from '@ttmm/domain';
import { db, type ExpenseLocal, type OutboxOp } from './db';
import { syncEngine } from './sync';

/**
 * Every change the app makes goes through here: it is saved on the device first (so the UI
 * updates instantly, online or not) and queued in the outbox for the server.
 */

type Row = Record<string, unknown> & { id: string; groupId: string };
export type Change = { entity: schemas.EntityName; row: Row } | { entity: schemas.EntityName; remove: { id: string; groupId: string } };

const ITEM_TABLES = () => [db.expense_items, db.expense_item_splits, db.expense_shares, db.expenses, db.expense_photos, db.photo_queue];

async function queue(entity: schemas.EntityName, kind: 'upsert' | 'delete', row: Row, baseVersion: number) {
  const existing = await db.outbox.where('rowId').equals(row.id).first();
  if (existing) {
    // Deleting something the server never saw: just forget it.
    if (kind === 'delete' && existing.baseVersion === 0) return void (await db.outbox.delete(existing.seq!));
    // One queued change per row: the newest wins, the original base version is kept.
    await db.outbox.update(existing.seq!, { kind, row, rev: existing.rev + 1, queuedAt: new Date().toISOString() });
  } else {
    if (kind === 'delete' && baseVersion === 0) return;
    const op: OutboxOp = { opId: uuidv7(), entity, kind, rowId: row.id, baseVersion, row, rev: 0, queuedAt: new Date().toISOString() };
    await db.outbox.add(op);
  }
}

/**
 * Apply several changes as one: they land on the device together and reach the server in
 * the same upload, so a bill is never seen half-saved. Rows are checked with the server's schemas.
 */
export async function write(changes: Change[]) {
  const parsed = changes.map((c) => {
    if (schemas.serverManagedEntities.includes(c.entity)) throw new Error(`${c.entity} are worked out automatically`);
    return 'row' in c ? { entity: c.entity, row: schemas.entitySchemas[c.entity].parse(c.row) as Row } : c;
  });
  const tables = [...new Set([...parsed.map((c) => db.entity(c.entity)), ...ITEM_TABLES(), db.outbox])];
  const touchedExpenses = new Set<string>();

  await db.transaction('rw', tables, async () => {
    const now = new Date().toISOString();
    for (const c of parsed) {
      const table = db.entity(c.entity);
      if ('row' in c) {
        const current = await table.get(c.row.id);
        const { version: _v, ...data } = c.row as Row & { version?: number };
        await table.put({ ...current, ...data, version: current?.version ?? 0, deleted: false, createdAt: current?.createdAt ?? now, updatedAt: now });
        await queue(c.entity, 'upsert', data as Row, current?.version ?? 0);
        const expenseId = c.entity === 'expenses' ? c.row.id : (c.row.expenseId as string | undefined);
        if (expenseId && (c.entity === 'expenses' || c.entity === 'expense_items' || c.entity === 'expense_item_splits')) touchedExpenses.add(expenseId);
      } else {
        const current = await table.get(c.remove.id);
        if (!current) continue;
        await queue(c.entity, 'delete', { id: c.remove.id, groupId: c.remove.groupId }, current.version);
        if (current.version === 0) await table.delete(c.remove.id);
        else await table.update(c.remove.id, { deleted: true, updatedAt: now });
        if (c.entity === 'expenses') {
          await db.expense_shares.where('expenseId').equals(c.remove.id).modify({ deleted: true });
          // The server erases the photos along with the expense; uploads still waiting are pointless.
          await db.expense_photos.where('expenseId').equals(c.remove.id).modify({ deleted: true });
          await db.photo_queue.where('expenseId').equals(c.remove.id).delete();
        }
        else if (c.entity === 'expense_items' || c.entity === 'expense_item_splits') touchedExpenses.add(current.expenseId as string);
      }
    }
    for (const id of touchedExpenses) await writeLocalShares(id);
  });
  syncEngine.schedule();
}

/** Create or update a row. */
export async function save(entity: schemas.EntityName, input: Row): Promise<Row> {
  const row = schemas.entitySchemas[entity].parse(input) as Row;
  await write([{ entity, row }]);
  return row;
}

/** Delete a row (kept as a tombstone until the server confirms). */
export async function remove(entity: schemas.EntityName, ref: { id: string; groupId: string }) {
  await write([{ entity, remove: ref }]);
}

/**
 * Balances must work offline, so the device works out an expense's shares itself with the
 * same domain code as the server. The ids match the server's, so its copy replaces these.
 */
async function writeLocalShares(expenseId: string) {
  const e = (await db.expenses.get(expenseId)) as ExpenseLocal | undefined;
  if (!e || e.deleted) return;
  let shares;
  try {
    const items =
      e.mode === 'itemized'
        ? billItemsFromRows(
            await db.expense_items.where('expenseId').equals(e.id).toArray(),
            await db.expense_item_splits.where('expenseId').equals(e.id).toArray(),
          )
        : [];
    shares = computeExpenseShares(e, items);
  } catch {
    return; // doesn't add up yet; the server says so and it shows on the sync screen
  }
  const keep = new Set<string>();
  for (const s of shares) {
    const id = shareId(e.id, s.memberId);
    keep.add(id);
    const cur = await db.expense_shares.get(id);
    await db.expense_shares.put({
      id,
      groupId: e.groupId,
      expenseId: e.id,
      memberId: s.memberId,
      paidMinor: s.paidMinor,
      owedMinor: s.owedMinor,
      version: cur?.version ?? 0,
      seq: cur?.seq,
      deleted: false,
    });
  }
  await db.expense_shares
    .where('expenseId')
    .equals(e.id)
    .filter((s) => !keep.has(s.id))
    .modify({ deleted: true });
}

export const newId = uuidv7;
