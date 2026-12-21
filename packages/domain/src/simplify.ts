import type { Debt } from './balances';
import type { MemberId, Minor } from './money';

/**
 * "Simplify debts": turn net balances into as few payments as practical.
 * Greedy: repeatedly match the biggest debtor with the biggest creditor.
 * Everyone's net position is unchanged; only who-pays-whom changes.
 * At most (people − 1) payments.
 */
export function simplifyDebts(net: ReadonlyMap<MemberId, Minor>): Debt[] {
  const creditors: { id: MemberId; amt: Minor }[] = [];
  const debtors: { id: MemberId; amt: Minor }[] = [];
  for (const [id, v] of net) {
    if (v > 0) creditors.push({ id, amt: v });
    else if (v < 0) debtors.push({ id, amt: -v });
  }
  const byAmount = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || a.id.localeCompare(b.id);

  const out: Debt[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const c = creditors[0]!;
    const d = debtors[0]!;
    const amt = Math.min(c.amt, d.amt);
    out.push({ from: d.id, to: c.id, amountMinor: amt });
    c.amt -= amt;
    d.amt -= amt;
    if (c.amt === 0) creditors.shift();
    if (d.amt === 0) debtors.shift();
  }
  return out;
}
