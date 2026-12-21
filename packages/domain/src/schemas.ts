import { z } from 'zod';
import { isValidUpiId } from './upi';

/**
 * Shared shapes for everything that syncs between devices and the server.
 * Both the web app (Dexie) and the API (Postgres) validate against these.
 */

export const id = z.string().uuid();
export const minor = z.number().int().safe();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const isoDateTime = z.string().datetime({ offset: true });

/** Columns every synced row carries. `version` and `seq` are set by the server. */
export const syncMeta = z.object({
  id,
  groupId: id,
  version: z.number().int().nonnegative().default(0),
  deleted: z.boolean().default(false),
  createdAt: isoDateTime.optional(),
  updatedAt: isoDateTime.optional(),
});

export const groupType = z.enum(['trip', 'home', 'couple', 'friend', 'other']);

export const groupRow = syncMeta.omit({ groupId: true }).extend({
  /** A group's own row uses its id as groupId for routing. */
  groupId: id,
  name: z.string().trim().min(1).max(80),
  type: groupType,
  currency: z.string().length(3).default('INR'),
  emoji: z.string().max(16).default('🧳'),
  startDate: isoDate.nullable().default(null),
  endDate: isoDate.nullable().default(null),
  simplifyDebts: z.boolean().default(true),
  createdBy: id,
});

export const memberRow = syncMeta.extend({
  userId: id.nullable(),
  displayName: z.string().trim().min(1).max(60),
  email: z.string().email().nullable().default(null),
  /** Where to pay this person (name@bank). */
  upiId: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v.toLowerCase()))
    .nullable()
    .refine((v) => v === null || isValidUpiId(v), 'That doesn’t look like a UPI ID (name@bank)')
    .default(null),
  role: z.enum(['owner', 'member']).default('member'),
  status: z.enum(['active', 'placeholder', 'left']).default('active'),
});

export const splitType = z.enum(['equal', 'exact', 'percent', 'shares', 'adjustment']);
export const itemSplitType = z.enum(['equal', 'exact', 'shares']);

export const expenseRow = syncMeta.extend({
  description: z.string().trim().min(1).max(120),
  dayNumber: z.number().int().positive().nullable().default(null),
  date: isoDate,
  amountMinor: minor.nonnegative(),
  currency: z.string().length(3).default('INR'),
  category: z.string().max(30).default('general'),
  mode: z.enum(['simple', 'itemized']),
  /** For simple mode. */
  splitType: splitType.nullable().default(null),
  /** For simple mode: percent/shares/exact/adjustment values keyed by memberId. */
  splitValues: z.record(z.number()).default({}),
  participantMemberIds: z.array(id).min(1),
  /** Who paid how much (paise), keyed by memberId. */
  paidBy: z.record(minor.nonnegative()),
  chargesMinor: minor.nonnegative().default(0),
  tipMinor: minor.nonnegative().default(0),
  discountMinor: minor.nonnegative().default(0),
  /** Itemized: "split the rest equally among…" */
  restMinor: minor.nonnegative().default(0),
  restMemberIds: z.array(id).default([]),
  notes: z.string().max(500).default(''),
  createdBy: id,
});

export const expenseItemRow = syncMeta.extend({
  expenseId: id,
  name: z.string().trim().min(1).max(80),
  qty: z.number().positive().max(999),
  unitMinor: minor.nonnegative(),
  splitType: itemSplitType,
  position: z.number().int().nonnegative(),
});

export const expenseItemSplitRow = syncMeta.extend({
  itemId: id,
  expenseId: id,
  memberId: id,
  /** Exact paise or a share count; null for equal splits. */
  value: z.number().nullable().default(null),
});

export const expenseShareRow = syncMeta.extend({
  expenseId: id,
  memberId: id,
  paidMinor: minor.nonnegative(),
  owedMinor: minor.nonnegative(),
});

export const settlementRow = syncMeta.extend({
  fromMemberId: id,
  toMemberId: id,
  amountMinor: minor.positive(),
  method: z.enum(['upi', 'cash', 'other']),
  note: z.string().max(200).default(''),
  date: isoDate,
  createdBy: id,
});

export const commentRow = syncMeta.extend({
  expenseId: id,
  userId: id,
  text: z.string().trim().min(1).max(1000),
});

export const activityRow = syncMeta.extend({
  actorId: id,
  type: z.string().max(40),
  refId: id.nullable(),
  summary: z.string().max(300),
});

/** Image formats a bill photo may be stored in (devices re-encode to WebP, or JPEG where WebP isn't available). */
export const photoMimeTypes = ['image/webp', 'image/jpeg', 'image/png'] as const;
/** Most photos one expense can have, and the largest one the server accepts. */
export const PHOTO_LIMITS = { perExpense: 4, maxBytes: 1_500_000, maxSide: 4000 } as const;

/** A bill photo's details. The image itself is uploaded and fetched separately (/api/photos/:id). */
export const expensePhotoRow = syncMeta.extend({
  expenseId: id,
  mime: z.enum(photoMimeTypes),
  bytes: z.number().int().positive().max(PHOTO_LIMITS.maxBytes),
  width: z.number().int().positive().max(PHOTO_LIMITS.maxSide),
  height: z.number().int().positive().max(PHOTO_LIMITS.maxSide),
  /** The user who added it. */
  createdBy: id,
});

export const entityNames = [
  'groups',
  'group_members',
  'expenses',
  'expense_items',
  'expense_item_splits',
  'expense_shares',
  'settlements',
  'comments',
  'activity',
  'expense_photos',
] as const;
export type EntityName = (typeof entityNames)[number];

/** Rows the server computes itself; devices never push these. */
export const serverManagedEntities: readonly EntityName[] = ['expense_shares', 'expense_photos'];

export const entitySchemas = {
  groups: groupRow,
  group_members: memberRow,
  expenses: expenseRow,
  expense_items: expenseItemRow,
  expense_item_splits: expenseItemSplitRow,
  expense_shares: expenseShareRow,
  settlements: settlementRow,
  comments: commentRow,
  activity: activityRow,
  expense_photos: expensePhotoRow,
} satisfies Record<EntityName, z.ZodTypeAny>;

export type GroupRow = z.infer<typeof groupRow>;
export type MemberRow = z.infer<typeof memberRow>;
export type ExpenseRow = z.infer<typeof expenseRow>;
export type ExpenseItemRow = z.infer<typeof expenseItemRow>;
export type ExpenseItemSplitRow = z.infer<typeof expenseItemSplitRow>;
export type ExpenseShareRow = z.infer<typeof expenseShareRow>;
export type SettlementRow = z.infer<typeof settlementRow>;
export type CommentRow = z.infer<typeof commentRow>;
export type ActivityRow = z.infer<typeof activityRow>;
export type ExpensePhotoRow = z.infer<typeof expensePhotoRow>;

/** One change made on a device, queued in the outbox and pushed to the server. */
export const syncOp = z.object({
  opId: id,
  entity: z.enum(entityNames),
  kind: z.enum(['upsert', 'delete']),
  /** Version the device last saw (0 for a new row). Used for conflict detection. */
  baseVersion: z.number().int().nonnegative(),
  row: z.record(z.unknown()),
});
export type SyncOp = z.infer<typeof syncOp>;

export const pushRequest = z.object({ ops: z.array(syncOp).max(500) });
export type PushRequest = z.infer<typeof pushRequest>;

export const pushResult = z.object({
  applied: z.array(z.object({ opId: id, version: z.number().int(), seq: z.number().int() })),
  /** Server's row won (last write wins); the device should take the server copy. */
  conflicts: z.array(z.object({ opId: id, entity: z.enum(entityNames), row: z.record(z.unknown()) })),
  rejected: z.array(z.object({ opId: id, reason: z.string() })),
  /** Expenses saved but whose shares couldn't be worked out yet (e.g. items still arriving). */
  warnings: z.array(z.object({ expenseId: id, reason: z.string() })).default([]),
});
export type PushResult = z.infer<typeof pushResult>;

export const pullResponse = z.object({
  cursor: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  changes: z.array(z.object({ entity: z.enum(entityNames), row: z.record(z.unknown()) })),
  /** Groups you were removed from since the cursor: delete their local data. */
  revokedGroupIds: z.array(id).default([]),
});
export type PullResponse = z.infer<typeof pullResponse>;
