import {
  expenseTitle,
  formatMoney,
  netBalances,
  pairwiseDebts,
  resolveDay,
  simplifyDebts,
  type Debt,
  type ExpenseForBalance,
} from '@ttmm/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { db, type ExpenseLocal, type ExpenseShareLocal, type GroupLocal, type MemberLocal, type SettlementLocal } from './db';
import { newId, remove, save } from './repo';

/**
 * Everything a group screen needs, read live from the device and worked out with the shared
 * money code (the same code the server uses), so balances are right offline too.
 */

export interface GroupData {
  group: GroupLocal;
  members: MemberLocal[];
  expenses: ExpenseLocal[];
  shares: ExpenseShareLocal[];
  settlements: SettlementLocal[];
}

const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);
const byCreated = (a: { createdAt?: string; id: string }, b: { createdAt?: string; id: string }) =>
  (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id);

async function loadGroup(groupId: string): Promise<GroupData | null> {
  const group = await db.groups.get(groupId);
  if (!group || group.deleted) return null;
  const [members, expenses, shares, settlements] = await Promise.all([
    db.group_members.where('groupId').equals(groupId).toArray(),
    db.expenses.where('groupId').equals(groupId).toArray(),
    db.expense_shares.where('groupId').equals(groupId).toArray(),
    db.settlements.where('groupId').equals(groupId).toArray(),
  ]);
  return { group, members: live(members).sort(byCreated), expenses: live(expenses), shares: live(shares), settlements: live(settlements) };
}

export interface GroupModel extends GroupData {
  me: MemberLocal | undefined;
  memberById: Map<string, MemberLocal>;
  sharesByExpense: Map<string, ExpenseShareLocal[]>;
  /** Positive: gets money back. */
  net: Map<string, number>;
  /** Who should pay whom (simplified if the group has that on). */
  debts: Debt[];
  totalSpentMinor: number;
  /** Expenses newest first. */
  sorted: ExpenseLocal[];
  name: (memberId: string) => string;
}

export function buildModel(d: GroupData, userId: string | undefined): GroupModel {
  const memberById = new Map(d.members.map((m) => [m.id, m]));
  const sharesByExpense = new Map<string, ExpenseShareLocal[]>();
  for (const s of d.shares) {
    const list = sharesByExpense.get(s.expenseId) ?? [];
    list.push(s);
    sharesByExpense.set(s.expenseId, list);
  }
  const forBalance: ExpenseForBalance[] = d.expenses.map((e) => ({ id: e.id, shares: sharesByExpense.get(e.id) ?? [] }));
  const net = netBalances(forBalance, d.settlements);
  const debts = d.group.simplifyDebts ? simplifyDebts(net) : pairwiseDebts(forBalance, d.settlements);
  const me = d.members.find((m) => m.userId === userId);
  const sorted = [...d.expenses].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return {
    ...d,
    me,
    memberById,
    sharesByExpense,
    net,
    debts,
    totalSpentMinor: d.expenses.reduce((a, e) => a + e.amountMinor, 0),
    sorted,
    name: (id) => (id === me?.id ? 'You' : (memberById.get(id)?.displayName ?? 'Someone')),
  };
}

/** undefined while loading, null if the group doesn't exist (or you were removed). */
export function useGroup(groupId: string | undefined): GroupModel | null | undefined {
  const { user } = useAuth();
  const data = useLiveQuery(() => (groupId ? loadGroup(groupId) : null), [groupId], undefined);
  return useMemo(() => (data ? buildModel(data, user?.id) : data), [data, user?.id]);
}

export interface GroupSummary {
  group: GroupLocal;
  memberCount: number;
  myNetMinor: number;
  lastActivity: string;
  totalSpentMinor: number;
  expenseCount: number;
  /** Current members (for avatar dots), with their colour index. */
  people: { id: string; name: string; index: number }[];
}

/** Someone you owe or who owes you, summed across every group you share. */
export interface PersonBalance {
  key: string;
  name: string;
  /** Their colour, as in the group they first appear in. */
  index: number;
  /** Positive: they owe you. */
  netMinor: number;
  /** Where it comes from, biggest first. */
  groups: { groupId: string; name: string; emoji: string; netMinor: number }[];
}

/** All your groups with your balance in each; and your totals across them. */
export function useAllGroups() {
  const { user } = useAuth();
  const all = useLiveQuery(async () => {
    const groups = live(await db.groups.toArray());
    return Promise.all(groups.map((g) => loadGroup(g.id)));
  }, []);
  return useMemo(() => {
    if (!all) return undefined;
    const summaries: GroupSummary[] = [];
    let getBack = 0;
    let owe = 0;
    const people = new Map<string, PersonBalance>();
    for (const d of all) {
      if (!d) continue;
      const m = buildModel(d, user?.id);
      if (!m.me) continue; // you left (or were removed); it disappears once the server confirms
      const myNet = m.me ? (m.net.get(m.me.id) ?? 0) : 0;
      if (myNet > 0) getBack += myNet;
      else owe -= myNet;
      const last = [d.group.updatedAt, ...d.expenses.map((e) => e.updatedAt), ...d.settlements.map((s) => s.updatedAt)]
        .filter(Boolean)
        .sort()
        .at(-1);
      const current = d.members.filter((x) => x.status !== 'left');
      summaries.push({
        group: d.group,
        memberCount: current.length,
        myNetMinor: myNet,
        lastActivity: last ?? d.group.createdAt ?? '',
        totalSpentMinor: m.totalSpentMinor,
        expenseCount: d.expenses.length,
        people: current.map((x) => ({ id: x.id, name: x.displayName, index: d.members.indexOf(x) })),
      });
      // Your part of this group's who-pays-whom, per person. A joined person is the same across groups.
      for (const debt of m.debts) {
        const other = debt.from === m.me.id ? debt.to : debt.to === m.me.id ? debt.from : null;
        if (!other) continue;
        const sign = debt.to === m.me.id ? 1 : -1;
        const who = m.memberById.get(other);
        const key = who?.userId ?? `${d.group.id}:${other}`;
        const p = people.get(key) ?? { key, name: m.name(other), index: Math.max(0, d.members.findIndex((x) => x.id === other)), netMinor: 0, groups: [] };
        p.netMinor += sign * debt.amountMinor;
        const g = p.groups.find((x) => x.groupId === d.group.id);
        if (g) g.netMinor += sign * debt.amountMinor;
        else p.groups.push({ groupId: d.group.id, name: d.group.name, emoji: d.group.emoji, netMinor: sign * debt.amountMinor });
        people.set(key, p);
      }
    }
    summaries.sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
    const balances = [...people.values()]
      .filter((p) => p.netMinor !== 0)
      .map((p) => ({ ...p, groups: p.groups.filter((g) => g.netMinor !== 0).sort((a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor)) }))
      .sort((a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor));
    return { groups: summaries, getBackMinor: getBack, oweMinor: owe, people: balances };
  }, [all, user?.id]);
}

/** Row ids with changes not yet on the server (for the "not synced yet" marker). */
export function usePendingIds() {
  return useLiveQuery(async () => new Set((await db.outbox.toArray()).map((o) => o.rowId)), [], new Set<string>());
}

/** What an expense means for one member: "you lent ₹870", "you borrowed ₹435". */
export function myPart(m: GroupModel, e: ExpenseLocal): { kind: 'lent' | 'borrowed' | 'none'; amountMinor: number } {
  const s = m.me && m.sharesByExpense.get(e.id)?.find((x) => x.memberId === m.me!.id);
  if (!s) return { kind: 'none', amountMinor: 0 };
  const n = s.paidMinor - s.owedMinor;
  return n > 0 ? { kind: 'lent', amountMinor: n } : n < 0 ? { kind: 'borrowed', amountMinor: -n } : { kind: 'none', amountMinor: 0 };
}

export function payersOf(e: ExpenseLocal): string[] {
  return Object.entries(e.paidBy)
    .filter(([, v]) => v > 0)
    .map(([id]) => id);
}

export function titleOf(e: ExpenseLocal, g: GroupLocal) {
  return expenseTitle(e.description, g.type === 'trip' ? resolveDay({ ...e, paidByMemberIds: [] }, g.startDate) : null);
}

// ── Writes ──

export async function logActivity(groupId: string, actorId: string, type: string, summary: string, refId: string | null = null) {
  await save('activity', { id: newId(), groupId, actorId, type, refId, summary: summary.slice(0, 300) });
}

export async function addPlaceholder(groupId: string, displayName: string) {
  const id = newId();
  await save('group_members', { id, groupId, userId: null, displayName: displayName.trim(), status: 'placeholder' });
  return id;
}

export async function recordPayment(
  m: GroupModel,
  userId: string,
  p: { from: string; to: string; amountMinor: number; method: 'upi' | 'cash' | 'other'; date: string; note?: string },
) {
  const id = newId();
  await save('settlements', { id, groupId: m.group.id, fromMemberId: p.from, toMemberId: p.to, amountMinor: p.amountMinor, method: p.method, date: p.date, note: p.note ?? '', createdBy: userId });
  const n = (mid: string) => m.memberById.get(mid)?.displayName ?? 'Someone';
  await logActivity(m.group.id, userId, 'settlement', `${n(p.from)} paid ${n(p.to)} ${formatMoney(p.amountMinor)}`, id);
  return id;
}

export async function deleteExpense(m: GroupModel, e: ExpenseLocal, userId: string) {
  await remove('expenses', { id: e.id, groupId: e.groupId });
  await logActivity(m.group.id, userId, 'expense_deleted', `Deleted “${titleOf(e, m.group)}” (${formatMoney(e.amountMinor)})`, e.id);
}

/** Members to show in pickers: everyone who hasn't left. */
export const activeMembers = (m: GroupModel) => m.members.filter((x) => x.status !== 'left');

/** Set where to pay someone who hasn't joined yet. Joined members' UPI IDs come from their own profile. */
export async function setMemberUpi(member: MemberLocal, upiId: string | null) {
  await save('group_members', { ...member, upiId: upiId?.trim() || null });
}
