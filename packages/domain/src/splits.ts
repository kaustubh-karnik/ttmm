import { allocate, allocateEqually, assertMinor, DomainError, type MemberId, type Minor } from './money';

/** How a simple (non-itemized) amount is divided among the chosen participants. */
export type SimpleSplit =
  | { type: 'equal'; memberIds: MemberId[] }
  /** Fixed paise per person; must add up to the total. */
  | { type: 'exact'; amounts: Record<MemberId, Minor> }
  /** Percent per person (up to 2 decimals); must add up to 100. */
  | { type: 'percent'; percents: Record<MemberId, number> }
  /** Whole-number shares, e.g. a couple counts as 2. */
  | { type: 'shares'; shares: Record<MemberId, number> }
  /** Equal split, then +/- paise per person (e.g. "+₹200 for Rohan's extra drink"). */
  | { type: 'adjustment'; memberIds: MemberId[]; adjustments: Record<MemberId, Minor> };

export type SplitType = SimpleSplit['type'];

/** Members that take part in a split, in a stable order. */
export function splitMembers(split: SimpleSplit): MemberId[] {
  switch (split.type) {
    case 'equal':
    case 'adjustment':
      return [...split.memberIds];
    case 'exact':
      return Object.keys(split.amounts);
    case 'percent':
      return Object.keys(split.percents);
    case 'shares':
      return Object.keys(split.shares);
  }
}

/**
 * Work out how much each participant owes for `total` paise.
 * The result always adds up to exactly `total`, or a DomainError explains why not.
 */
export function computeSimpleSplit(total: Minor, split: SimpleSplit): Map<MemberId, Minor> {
  assertMinor(total, 'total');
  if (total < 0) throw new DomainError('negative_total', 'An expense cannot be negative');

  switch (split.type) {
    case 'equal': {
      const ids = unique(split.memberIds);
      if (ids.length === 0) throw new DomainError('no_people', 'Pick at least one person');
      return allocateEqually(total, ids);
    }

    case 'exact': {
      const entries = Object.entries(split.amounts);
      if (entries.length === 0) throw new DomainError('no_people', 'Pick at least one person');
      let s = 0;
      for (const [id, v] of entries) {
        assertMinor(v, `amount for ${id}`);
        if (v < 0) throw new DomainError('negative_share', 'Amounts cannot be negative');
        s += v;
      }
      if (s !== total) {
        throw new DomainError(
          'exact_mismatch',
          `Amounts add up to ${s} paise but the expense is ${total} paise (${s > total ? 'over' : 'short'} by ${Math.abs(s - total)})`,
        );
      }
      return new Map(entries);
    }

    case 'percent': {
      const entries = Object.entries(split.percents);
      if (entries.length === 0) throw new DomainError('no_people', 'Pick at least one person');
      const pctSum = entries.reduce((a, [, p]) => a + p, 0);
      if (Math.abs(pctSum - 100) > 0.001) {
        throw new DomainError('percent_mismatch', `Percentages add up to ${round2(pctSum)}%, not 100%`);
      }
      const parts = allocate(total, entries.map(([, p]) => p));
      return new Map(entries.map(([id], i) => [id, parts[i]!]));
    }

    case 'shares': {
      const entries = Object.entries(split.shares).filter(([, s]) => s > 0);
      if (entries.length === 0) throw new DomainError('no_people', 'Give at least one person a share');
      if (entries.some(([, s]) => !Number.isInteger(s))) {
        throw new DomainError('invalid_shares', 'Shares must be whole numbers');
      }
      const parts = allocate(total, entries.map(([, s]) => s));
      return new Map(entries.map(([id], i) => [id, parts[i]!]));
    }

    case 'adjustment': {
      const ids = unique(split.memberIds);
      if (ids.length === 0) throw new DomainError('no_people', 'Pick at least one person');
      let adjSum = 0;
      for (const id of Object.keys(split.adjustments)) {
        if (!ids.includes(id)) throw new DomainError('unknown_member', 'Adjustment for someone not in the split');
        const v = split.adjustments[id]!;
        assertMinor(v, `adjustment for ${id}`);
        adjSum += v;
      }
      const base = allocateEqually(total - adjSum, ids);
      const out = new Map<MemberId, Minor>();
      for (const id of ids) {
        const v = base.get(id)! + (split.adjustments[id] ?? 0);
        if (v < 0) throw new DomainError('negative_share', 'An adjustment makes someone owe less than ₹0');
        out.set(id, v);
      }
      return out;
    }
  }
}

/** Who paid how much. Must add up to the expense total. */
export function validatePayers(total: Minor, paid: Record<MemberId, Minor>): Map<MemberId, Minor> {
  const entries = Object.entries(paid).filter(([, v]) => v !== 0);
  if (entries.length === 0) throw new DomainError('no_payer', 'Pick who paid');
  let s = 0;
  for (const [id, v] of entries) {
    assertMinor(v, `paid by ${id}`);
    if (v < 0) throw new DomainError('negative_paid', 'Paid amounts cannot be negative');
    s += v;
  }
  if (s !== total) {
    throw new DomainError('payer_mismatch', `Paid amounts add up to ${s} paise but the expense is ${total} paise`);
  }
  return new Map(entries);
}

export interface ShareRow {
  memberId: MemberId;
  paidMinor: Minor;
  owedMinor: Minor;
}

/** Merge "who paid" and "who owes" into one row per member (the stored `expense_shares`). */
export function toShareRows(paid: Map<MemberId, Minor>, owed: Map<MemberId, Minor>): ShareRow[] {
  const ids = unique([...paid.keys(), ...owed.keys()]);
  return ids
    .map((memberId) => ({ memberId, paidMinor: paid.get(memberId) ?? 0, owedMinor: owed.get(memberId) ?? 0 }))
    .filter((r) => r.paidMinor !== 0 || r.owedMinor !== 0);
}

export function unique<T>(xs: readonly T[]): T[] {
  return [...new Set(xs)];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
