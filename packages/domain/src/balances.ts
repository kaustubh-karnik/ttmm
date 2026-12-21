import { allocate, type MemberId, type Minor } from './money';
import type { ShareRow } from './splits';

export interface ExpenseForBalance {
  id: string;
  shares: ShareRow[];
}

export interface SettlementForBalance {
  fromMemberId: MemberId;
  toMemberId: MemberId;
  amountMinor: Minor;
}

/** One "A owes B ₹x" line. */
export interface Debt {
  from: MemberId;
  to: MemberId;
  amountMinor: Minor;
}

/**
 * Net balance per member: positive = gets money back, negative = owes.
 * Always sums to 0 across the group.
 */
export function netBalances(
  expenses: readonly ExpenseForBalance[],
  settlements: readonly SettlementForBalance[],
): Map<MemberId, Minor> {
  const net = new Map<MemberId, Minor>();
  const add = (id: MemberId, v: Minor) => net.set(id, (net.get(id) ?? 0) + v);
  for (const e of expenses) {
    for (const s of e.shares) add(s.memberId, s.paidMinor - s.owedMinor);
  }
  for (const s of settlements) {
    // The payer has given money, so they are owed less / owe less.
    add(s.fromMemberId, s.amountMinor);
    add(s.toMemberId, -s.amountMinor);
  }
  return net;
}

/**
 * Debts without simplification: inside each expense, everyone who owes pays the people who
 * paid, in proportion to how much each payer covered. Then pairs are netted (A→B minus B→A)
 * and settlements are applied. This matches what people expect: "I owe Rohan for the lunch he paid".
 */
export function pairwiseDebts(
  expenses: readonly ExpenseForBalance[],
  settlements: readonly SettlementForBalance[],
): Debt[] {
  // key "from|to" → amount from owes to
  const owe = new Map<string, Minor>();
  const add = (from: MemberId, to: MemberId, v: Minor) => {
    if (from === to || v === 0) return;
    const k = `${from}|${to}`;
    owe.set(k, (owe.get(k) ?? 0) + v);
  };

  for (const e of expenses) {
    const creditors: { id: MemberId; amt: Minor }[] = [];
    const debtors: { id: MemberId; amt: Minor }[] = [];
    for (const s of e.shares) {
      const n = s.paidMinor - s.owedMinor;
      if (n > 0) creditors.push({ id: s.memberId, amt: n });
      else if (n < 0) debtors.push({ id: s.memberId, amt: -n });
    }
    if (creditors.length === 0) continue;
    for (const d of debtors) {
      const parts = allocate(d.amt, creditors.map((c) => c.amt));
      creditors.forEach((c, i) => add(d.id, c.id, parts[i]!));
    }
  }

  for (const s of settlements) add(s.toMemberId, s.fromMemberId, s.amountMinor);

  // Net each pair.
  const out: Debt[] = [];
  const done = new Set<string>();
  for (const [k, v] of owe) {
    const [a, b] = k.split('|') as [MemberId, MemberId];
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (done.has(pair)) continue;
    done.add(pair);
    const back = owe.get(`${b}|${a}`) ?? 0;
    const n = v - back;
    if (n > 0) out.push({ from: a, to: b, amountMinor: n });
    else if (n < 0) out.push({ from: b, to: a, amountMinor: -n });
  }
  return out.sort((x, y) => y.amountMinor - x.amountMinor || x.from.localeCompare(y.from));
}

/** What one member owes / is owed, from a list of debts. */
export function debtsFor(member: MemberId, debts: readonly Debt[]): { owes: Debt[]; owed: Debt[] } {
  return {
    owes: debts.filter((d) => d.from === member),
    owed: debts.filter((d) => d.to === member),
  };
}
