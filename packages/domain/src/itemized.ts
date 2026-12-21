import { addInto, allocateEqually, assertMinor, DomainError, type MemberId, type Minor } from './money';
import { computeSimpleSplit, unique } from './splits';

/**
 * Mixed / itemized bills: every line item has its own people and its own rule.
 * Tax/charges, tip and discount are shared EQUALLY among everyone on the bill.
 *
 * Example: pizza equal among A,B,C · beer between B,D · dessert only A · GST split equally A,B,C,D.
 */
export type ItemRule =
  | { type: 'equal'; memberIds: MemberId[] }
  | { type: 'exact'; amounts: Record<MemberId, Minor> }
  | { type: 'shares'; shares: Record<MemberId, number> };

export interface BillItem {
  id: string;
  name: string;
  /** Quantity, usually a whole number. Line amount = round(qty × unitMinor). */
  qty: number;
  unitMinor: Minor;
  rule: ItemRule;
}

export interface ItemizedBill {
  items: BillItem[];
  /** "Split the rest equally among…" for anything not itemized. */
  rest?: { amountMinor: Minor; memberIds: MemberId[] } | null;
  /** Tax + service charge + other charges. Split equally. */
  chargesMinor?: Minor;
  /** Split equally. */
  tipMinor?: Minor;
  /** A positive number that is taken off the bill, split equally. */
  discountMinor?: Minor;
  /** Who shares charges/tip/discount. Defaults to everyone with at least one item (or in "rest"). */
  sharedAmongIds?: MemberId[] | null;
}

export type BreakdownKind = 'item' | 'rest' | 'charges' | 'tip' | 'discount';

export interface BreakdownLine {
  kind: BreakdownKind;
  label: string;
  amountMinor: Minor;
}

export interface ItemizedResult {
  /** Items + rest + charges + tip − discount. */
  totalMinor: Minor;
  itemsSubtotalMinor: Minor;
  /** Everyone who owes something on this bill, in first-seen order. */
  participants: MemberId[];
  owed: Map<MemberId, Minor>;
  breakdown: Map<MemberId, BreakdownLine[]>;
}

export function lineAmount(item: Pick<BillItem, 'qty' | 'unitMinor'>): Minor {
  assertMinor(item.unitMinor, 'item price');
  if (!(item.qty > 0)) throw new DomainError('invalid_qty', 'Quantity must be more than 0');
  return Math.round(item.qty * item.unitMinor);
}

export function itemRuleMembers(rule: ItemRule): MemberId[] {
  switch (rule.type) {
    case 'equal':
      return unique(rule.memberIds);
    case 'exact':
      return Object.keys(rule.amounts);
    case 'shares':
      return Object.entries(rule.shares)
        .filter(([, s]) => s > 0)
        .map(([id]) => id);
  }
}

export function computeItemizedBill(bill: ItemizedBill): ItemizedResult {
  const owed = new Map<MemberId, Minor>();
  const breakdown = new Map<MemberId, BreakdownLine[]>();
  const participants: MemberId[] = [];
  const seen = new Set<MemberId>();

  const note = (id: MemberId, line: BreakdownLine) => {
    if (!seen.has(id)) {
      seen.add(id);
      participants.push(id);
    }
    owed.set(id, (owed.get(id) ?? 0) + line.amountMinor);
    const lines = breakdown.get(id) ?? [];
    lines.push(line);
    breakdown.set(id, lines);
  };

  let itemsSubtotal = 0;
  for (const item of bill.items) {
    const amount = lineAmount(item);
    itemsSubtotal += amount;
    if (amount === 0) continue;
    const name = item.name.trim() || 'Item';
    const members = itemRuleMembers(item.rule);
    if (members.length === 0) {
      throw new DomainError('item_no_people', `Pick who shared "${name}"`);
    }
    const rule = item.rule;
    // Each item rule is a simple split of the line amount; errors are prefixed with the item name.
    const parts = withItemName(name, () => computeSimpleSplit(amount, rule));

    const totalShares = rule.type === 'shares' ? Object.values(rule.shares).reduce((a, b) => a + Math.max(0, b), 0) : 0;
    for (const [id, v] of parts) {
      let label = name;
      if (rule.type === 'equal' && members.length > 1) label = `${name} (1/${members.length})`;
      if (rule.type === 'shares' && members.length > 1) label = `${name} (${rule.shares[id]}/${totalShares})`;
      note(id, { kind: 'item', label, amountMinor: v });
    }
  }

  const rest = bill.rest;
  if (rest && rest.amountMinor !== 0) {
    assertMinor(rest.amountMinor, 'rest of the bill');
    if (rest.amountMinor < 0) throw new DomainError('negative_rest', 'The rest of the bill cannot be negative');
    const ids = unique(rest.memberIds);
    if (ids.length === 0) throw new DomainError('rest_no_people', 'Pick who shares the rest of the bill');
    for (const [id, v] of allocateEqually(rest.amountMinor, ids)) {
      note(id, { kind: 'rest', label: ids.length > 1 ? `Rest of bill (1/${ids.length})` : 'Rest of bill', amountMinor: v });
    }
  }

  const sharedAmong = unique(bill.sharedAmongIds?.length ? bill.sharedAmongIds : participants);
  const equalExtra = (kind: BreakdownKind, label: string, amount: Minor | undefined, sign: 1 | -1) => {
    if (!amount) return;
    assertMinor(amount, label);
    if (amount < 0) throw new DomainError('negative_extra', `${label} cannot be negative`);
    if (sharedAmong.length === 0) throw new DomainError('extra_no_people', `Nobody to share ${label.toLowerCase()} with`);
    const parts = allocateEqually(sign * amount, sharedAmong);
    const suffix = sharedAmong.length > 1 ? ` (1/${sharedAmong.length})` : '';
    for (const [id, v] of parts) note(id, { kind, label: `${label}${suffix}`, amountMinor: v });
  };
  equalExtra('charges', 'Tax & charges', bill.chargesMinor, 1);
  equalExtra('tip', 'Tip', bill.tipMinor, 1);
  equalExtra('discount', 'Discount', bill.discountMinor, -1);

  for (const v of owed.values()) {
    if (v < 0) throw new DomainError('negative_share', 'The discount is bigger than what someone ordered');
  }

  const totalMinor =
    itemsSubtotal + (rest?.amountMinor ?? 0) + (bill.chargesMinor ?? 0) + (bill.tipMinor ?? 0) - (bill.discountMinor ?? 0);

  return { totalMinor, itemsSubtotalMinor: itemsSubtotal, participants, owed, breakdown };
}

/**
 * How far the itemized total is from the amount printed on the bill.
 * 0 means it can be saved; positive means items add up to more than the bill.
 */
export function billDifference(billAmountMinor: Minor, result: ItemizedResult): Minor {
  return result.totalMinor - billAmountMinor;
}

/** Convenience: merge the per-member amounts of several results (e.g. preview of a day). */
export function mergeOwed(results: ItemizedResult[]): Map<MemberId, Minor> {
  const out = new Map<MemberId, Minor>();
  for (const r of results) addInto(out, r.owed);
  return out;
}

function withItemName<T>(name: string, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof DomainError) throw new DomainError(e.code, `${name}: ${e.message}`);
    throw e;
  }
}
