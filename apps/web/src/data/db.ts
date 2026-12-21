import { schemas } from '@ttmm/domain';
import Dexie, { type EntityTable } from 'dexie';

/**
 * The device's own copy of everything (IndexedDB via Dexie). The UI reads only from here,
 * so the app works the same online and offline. The sync engine keeps it in step with the server.
 */

/** A row as stored on the device: the shared shape plus the server's bookkeeping. */
export type Local<T> = T & { version: number; seq?: number; deleted: boolean; createdAt?: string; updatedAt?: string };

export type GroupLocal = Local<schemas.GroupRow & { inviteCode?: string }>;
export type MemberLocal = Local<schemas.MemberRow>;
export type ExpenseLocal = Local<schemas.ExpenseRow>;
export type ExpenseItemLocal = Local<schemas.ExpenseItemRow>;
export type ExpenseItemSplitLocal = Local<schemas.ExpenseItemSplitRow>;
export type ExpenseShareLocal = Local<schemas.ExpenseShareRow>;
export type SettlementLocal = Local<schemas.SettlementRow>;
export type CommentLocal = Local<schemas.CommentRow>;
export type ActivityLocal = Local<schemas.ActivityRow>;
export type ExpensePhotoLocal = Local<schemas.ExpensePhotoRow>;

/** A bill photo waiting to reach the server: the image to upload, or a removal to send. */
export interface PhotoOp {
  seq?: number;
  photoId: string;
  kind: 'upload' | 'delete';
  groupId: string;
  expenseId: string;
  /** The compressed image (uploads only). It stays on this device until the server has it. */
  blob?: Blob;
  width?: number;
  height?: number;
  queuedAt: string;
}

/** A change waiting to be sent to the server. One per row: later edits replace the queued row. */
export interface OutboxOp {
  seq?: number;
  opId: string;
  entity: schemas.EntityName;
  kind: 'upsert' | 'delete';
  rowId: string;
  baseVersion: number;
  row: Record<string, unknown>;
  /** Bumped when a queued op is replaced, so an in-flight push doesn't remove the newer edit. */
  rev: number;
  queuedAt: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

/** A change the server refused, kept for the sync details screen. */
export interface SyncProblem {
  id?: number;
  at: string;
  entity: string;
  rowId: string;
  reason: string;
  kind: 'rejected' | 'warning';
}

export class TtmmDb extends Dexie {
  groups!: EntityTable<GroupLocal, 'id'>;
  group_members!: EntityTable<MemberLocal, 'id'>;
  expenses!: EntityTable<ExpenseLocal, 'id'>;
  expense_items!: EntityTable<ExpenseItemLocal, 'id'>;
  expense_item_splits!: EntityTable<ExpenseItemSplitLocal, 'id'>;
  expense_shares!: EntityTable<ExpenseShareLocal, 'id'>;
  settlements!: EntityTable<SettlementLocal, 'id'>;
  comments!: EntityTable<CommentLocal, 'id'>;
  activity!: EntityTable<ActivityLocal, 'id'>;
  expense_photos!: EntityTable<ExpensePhotoLocal, 'id'>;
  photo_queue!: EntityTable<PhotoOp, 'seq'>;
  outbox!: EntityTable<OutboxOp, 'seq'>;
  meta!: EntityTable<MetaEntry, 'key'>;
  problems!: EntityTable<SyncProblem, 'id'>;

  constructor() {
    super('ttmm');
    this.version(1).stores({
      groups: 'id, seq',
      group_members: 'id, groupId, userId',
      expenses: 'id, groupId, date',
      expense_items: 'id, groupId, expenseId',
      expense_item_splits: 'id, groupId, expenseId, itemId',
      expense_shares: 'id, groupId, expenseId, memberId',
      settlements: 'id, groupId',
      comments: 'id, groupId, expenseId',
      activity: 'id, groupId',
      outbox: '++seq, &rowId, entity',
      meta: 'key',
      problems: '++id, at',
    });
    // Bill photos: their details sync like other rows; images wait in photo_queue until uploaded.
    this.version(2).stores({
      expense_photos: 'id, groupId, expenseId',
      photo_queue: '++seq, &photoId, expenseId, groupId',
    });
  }

  entity(entity: schemas.EntityName) {
    return this[entity] as unknown as EntityTable<Local<Record<string, unknown> & { id: string; groupId: string }>, 'id'>;
  }

  get entityTables() {
    return schemas.entityNames.map((e) => this.entity(e));
  }
}

export const db = new TtmmDb();

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  return ((await db.meta.get(key))?.value as T | undefined) ?? fallback;
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

/** Wipes everything on this device (sign-out, account switch). */
export async function clearLocalData() {
  await db.transaction('rw', [...db.entityTables, db.outbox, db.meta, db.problems, db.photo_queue], async () => {
    await Promise.all([...db.entityTables, db.outbox, db.meta, db.problems, db.photo_queue].map((t) => t.clear()));
  });
  // Photos viewed on this device (kept by the service worker for offline use).
  if ('caches' in window) await caches.delete('bill-photos').catch(() => undefined);
}
