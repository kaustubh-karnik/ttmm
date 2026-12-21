import { billDifference, computeItemizedBill, type BillItem, type ItemizedResult } from './itemized';
import { DomainError, type MemberId, type Minor } from './money';
import type { ExpenseItemRow, ExpenseItemSplitRow, ExpenseRow } from './schemas';
import { computeSimpleSplit, toShareRows, validatePayers, type ShareRow, type SimpleSplit } from './splits';

/**
 * Single source of truth for "who owes what" on an expense, used by the app (to store
 * expense_shares and show previews) and by the API (to reject inconsistent data).
 */

type ExpenseInput = Pick<
  ExpenseRow,
  | 'amountMinor'
  | 'mode'
  | 'splitType'
  | 'splitValues'
  | 'participantMemberIds'
  | 'paidBy'
  | 'chargesMinor'
  | 'tipMinor'
  | 'discountMinor'
  | 'restMinor'
  | 'restMemberIds'
>;

export function simpleSplitFromRow(e: ExpenseInput): SimpleSplit {
  const ids = e.participantMemberIds;
  const values = e.splitValues ?? {};
  const pick = () => Object.fromEntries(ids.map((id) => [id, values[id] ?? 0]));
  switch (e.splitType ?? 'equal') {
    case 'equal':
      return { type: 'equal', memberIds: ids };
    case 'exact':
      return { type: 'exact', amounts: pick() };
    case 'percent':
      return { type: 'percent', percents: pick() };
    case 'shares':
      return { type: 'shares', shares: pick() };
    case 'adjustment':
      return { type: 'adjustment', memberIds: ids, adjustments: pick() };
  }
}

export function billItemsFromRows(
  items: readonly Pick<ExpenseItemRow, 'id' | 'name' | 'qty' | 'unitMinor' | 'splitType' | 'position' | 'deleted'>[],
  splits: readonly Pick<ExpenseItemSplitRow, 'itemId' | 'memberId' | 'value' | 'deleted'>[],
): BillItem[] {
  return items
    .filter((i) => !i.deleted)
    .sort((a, b) => a.position - b.position)
    .map((i) => {
      const mine = splits.filter((s) => s.itemId === i.id && !s.deleted);
      const values = Object.fromEntries(mine.map((s) => [s.memberId, s.value ?? 0]));
      const rule: BillItem['rule'] =
        i.splitType === 'equal'
          ? { type: 'equal', memberIds: mine.map((s) => s.memberId) }
          : i.splitType === 'exact'
            ? { type: 'exact', amounts: values }
            : { type: 'shares', shares: values };
      return { id: i.id, name: i.name, qty: i.qty, unitMinor: i.unitMinor, rule };
    });
}

export function computeItemized(e: ExpenseInput, items: BillItem[]): ItemizedResult {
  return computeItemizedBill({
    items,
    rest: e.restMinor ? { amountMinor: e.restMinor, memberIds: e.restMemberIds } : null,
    chargesMinor: e.chargesMinor,
    tipMinor: e.tipMinor,
    discountMinor: e.discountMinor,
  });
}

/** Owed amounts per member, validated against the expense total. */
export function computeOwed(e: ExpenseInput, items: BillItem[] = []): Map<MemberId, Minor> {
  if (e.mode === 'simple') return computeSimpleSplit(e.amountMinor, simpleSplitFromRow(e));
  const r = computeItemized(e, items);
  const diff = billDifference(e.amountMinor, r);
  if (diff !== 0) {
    throw new DomainError(
      'bill_mismatch',
      `Items and charges add up to ${r.totalMinor} paise but the bill is ${e.amountMinor} paise`,
    );
  }
  return r.owed;
}

/** The rows stored in `expense_shares`. */
export function computeExpenseShares(e: ExpenseInput, items: BillItem[] = []): ShareRow[] {
  const paid = validatePayers(e.amountMinor, e.paidBy);
  return toShareRows(paid, computeOwed(e, items));
}
