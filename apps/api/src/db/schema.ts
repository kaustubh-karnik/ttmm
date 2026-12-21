import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  customType,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Plain PostgreSQL only (no extensions), so it runs on any host:
 * AWS RDS, Azure Database for PostgreSQL, Heroku Postgres, Neon, a Docker container…
 *
 * Money columns are integer paise (`*_minor`). Every synced table carries:
 *   version — bumped on each write (conflict detection)
 *   seq     — global, ever-increasing change number (the pull cursor)
 *   deleted — tombstone so deletes sync to offline devices
 */

export const syncSeq = pgSequence('sync_seq', { startWith: 1 });

const syncColumns = () => ({
  id: uuid('id').primaryKey(),
  groupId: uuid('group_id').notNull(),
  version: integer('version').notNull().default(1),
  seq: bigint('seq', { mode: 'number' })
    .notNull()
    .default(sql`nextval('sync_seq')`),
  deleted: boolean('deleted').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const syncIndex = (name: string) => (t: { groupId: any; seq: any }) => [index(`${name}_group_seq_idx`).on(t.groupId, t.seq)];

// ───────────── Accounts (not synced to other members) ─────────────

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    googleSub: text('google_sub').notNull(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    upiId: text('upi_id'),
    defaultCurrency: text('default_currency').notNull().default('INR'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_google_sub_idx').on(t.googleSub)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    /** The token this one replaced. Still accepted briefly, so two tabs refreshing at once don't sign each other out. */
    previousTokenHash: text('previous_token_hash'),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId), uniqueIndex('sessions_token_idx').on(t.refreshTokenHash), index('sessions_prev_token_idx').on(t.previousTokenHash)],
);

// ───────────── Synced group data ─────────────

export const groups = pgTable(
  'groups',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    type: text('type', { enum: ['trip', 'home', 'couple', 'friend', 'other'] }).notNull(),
    currency: text('currency').notNull().default('INR'),
    emoji: text('emoji').notNull().default('🧳'),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    simplifyDebts: boolean('simplify_debts').notNull().default(true),
    inviteCode: text('invite_code').notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [uniqueIndex('groups_invite_code_idx').on(t.inviteCode), index('groups_seq_idx').on(t.seq)],
);

export const groupMembers = pgTable(
  'group_members',
  {
    ...syncColumns(),
    /** Null for placeholder members added by name before they join. */
    userId: uuid('user_id'),
    displayName: text('display_name').notNull(),
    email: text('email'),
    /** Where to pay this person. Copied from their profile once they join; typed in for placeholders. */
    upiId: text('upi_id'),
    role: text('role', { enum: ['owner', 'member'] }).notNull().default('member'),
    status: text('status', { enum: ['active', 'placeholder', 'left'] }).notNull().default('active'),
  },
  (t) => [...syncIndex('group_members')(t), index('group_members_user_idx').on(t.userId)],
);

export const expenses = pgTable(
  'expenses',
  {
    ...syncColumns(),
    description: text('description').notNull(),
    dayNumber: integer('day_number'),
    date: date('date', { mode: 'string' }).notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('INR'),
    category: text('category').notNull().default('general'),
    mode: text('mode', { enum: ['simple', 'itemized'] }).notNull(),
    splitType: text('split_type', { enum: ['equal', 'exact', 'percent', 'shares', 'adjustment'] }),
    splitValues: jsonb('split_values').$type<Record<string, number>>().notNull().default({}),
    participantMemberIds: uuid('participant_member_ids').array().notNull(),
    paidBy: jsonb('paid_by').$type<Record<string, number>>().notNull(),
    chargesMinor: bigint('charges_minor', { mode: 'number' }).notNull().default(0),
    tipMinor: bigint('tip_minor', { mode: 'number' }).notNull().default(0),
    discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
    restMinor: bigint('rest_minor', { mode: 'number' }).notNull().default(0),
    restMemberIds: uuid('rest_member_ids').array().notNull().default(sql`'{}'::uuid[]`),
    notes: text('notes').notNull().default(''),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [...syncIndex('expenses')(t), index('expenses_group_date_idx').on(t.groupId, t.date)],
);

export const expenseItems = pgTable(
  'expense_items',
  {
    ...syncColumns(),
    expenseId: uuid('expense_id').notNull(),
    name: text('name').notNull(),
    qty: real('qty').notNull().default(1),
    unitMinor: bigint('unit_minor', { mode: 'number' }).notNull(),
    splitType: text('split_type', { enum: ['equal', 'exact', 'shares'] }).notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [...syncIndex('expense_items')(t), index('expense_items_expense_idx').on(t.expenseId)],
);

export const expenseItemSplits = pgTable(
  'expense_item_splits',
  {
    ...syncColumns(),
    itemId: uuid('item_id').notNull(),
    expenseId: uuid('expense_id').notNull(),
    memberId: uuid('member_id').notNull(),
    /** Exact paise or share count; null for equal splits. */
    value: real('value'),
  },
  (t) => [...syncIndex('expense_item_splits')(t), index('expense_item_splits_expense_idx').on(t.expenseId)],
);

export const expenseShares = pgTable(
  'expense_shares',
  {
    ...syncColumns(),
    expenseId: uuid('expense_id').notNull(),
    memberId: uuid('member_id').notNull(),
    paidMinor: bigint('paid_minor', { mode: 'number' }).notNull().default(0),
    owedMinor: bigint('owed_minor', { mode: 'number' }).notNull().default(0),
  },
  (t) => [...syncIndex('expense_shares')(t), index('expense_shares_expense_idx').on(t.expenseId)],
);

export const settlements = pgTable(
  'settlements',
  {
    ...syncColumns(),
    fromMemberId: uuid('from_member_id').notNull(),
    toMemberId: uuid('to_member_id').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    method: text('method', { enum: ['upi', 'cash', 'other'] }).notNull(),
    note: text('note').notNull().default(''),
    date: date('date', { mode: 'string' }).notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [...syncIndex('settlements')(t)],
);

export const comments = pgTable(
  'comments',
  {
    ...syncColumns(),
    expenseId: uuid('expense_id').notNull(),
    userId: uuid('user_id').notNull(),
    text: text('text').notNull(),
  },
  (t) => [...syncIndex('comments')(t)],
);

export const activity = pgTable(
  'activity',
  {
    ...syncColumns(),
    actorId: uuid('actor_id').notNull(),
    type: text('type').notNull(),
    refId: uuid('ref_id'),
    summary: text('summary').notNull(),
  },
  (t) => [...syncIndex('activity')(t)],
);

/** Raw bytes column (drizzle has no built-in bytea). */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => 'bytea' });

/** A bill photo's details; synced to every member. */
export const expensePhotos = pgTable(
  'expense_photos',
  {
    ...syncColumns(),
    expenseId: uuid('expense_id').notNull(),
    mime: text('mime', { enum: ['image/webp', 'image/jpeg', 'image/png'] }).notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [...syncIndex('expense_photos')(t), index('expense_photos_expense_idx').on(t.expenseId)],
);

/** The image itself, kept apart so syncing never carries it. Deleted when the photo is. */
export const expensePhotoData = pgTable('expense_photo_data', {
  photoId: uuid('photo_id')
    .primaryKey()
    .references(() => expensePhotos.id, { onDelete: 'cascade' }),
  data: bytea('data').notNull(),
});

/** Synced tables keyed by the entity names used in the sync protocol. */
export const syncedTables = {
  groups,
  group_members: groupMembers,
  expenses,
  expense_items: expenseItems,
  expense_item_splits: expenseItemSplits,
  expense_shares: expenseShares,
  settlements,
  comments,
  activity,
  expense_photos: expensePhotos,
} as const;
