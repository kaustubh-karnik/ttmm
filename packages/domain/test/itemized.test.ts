import { describe, expect, it } from 'vitest';
import { billDifference, computeExpenseShares, computeItemizedBill, sum } from '../src';

describe('mixed itemized bill', () => {
  // Pizza ₹675 equal among A,B,C · Beer 2 × ₹180 between B,D · Dessert ₹150 only A
  // GST ₹120 split EQUALLY among everyone on the bill (A,B,C,D).
  const bill = computeItemizedBill({
    items: [
      { id: 'pizza', name: 'Pizza', qty: 1, unitMinor: 67500, rule: { type: 'equal', memberIds: ['A', 'B', 'C'] } },
      { id: 'beer', name: 'Beer', qty: 2, unitMinor: 18000, rule: { type: 'equal', memberIds: ['B', 'D'] } },
      { id: 'dessert', name: 'Dessert', qty: 1, unitMinor: 15000, rule: { type: 'equal', memberIds: ['A'] } },
    ],
    chargesMinor: 12000,
  });

  it('totals match the bill to the paisa', () => {
    expect(bill.itemsSubtotalMinor).toBe(67500 + 36000 + 15000);
    expect(bill.totalMinor).toBe(67500 + 36000 + 15000 + 12000);
    expect(sum(bill.owed.values())).toBe(bill.totalMinor);
    expect(billDifference(130500, bill)).toBe(0);
  });

  it('each person pays their items plus an equal slice of tax', () => {
    expect(bill.participants).toEqual(['A', 'B', 'C', 'D']);
    expect(bill.owed.get('A')).toBe(22500 + 15000 + 3000);
    expect(bill.owed.get('B')).toBe(22500 + 18000 + 3000);
    expect(bill.owed.get('C')).toBe(22500 + 3000);
    expect(bill.owed.get('D')).toBe(18000 + 3000);
  });

  it('explains each person total', () => {
    expect(bill.breakdown.get('B')!.map((l) => l.label)).toEqual(['Pizza (1/3)', 'Beer (1/2)', 'Tax & charges (1/4)']);
  });

  it('people not on the bill owe nothing', () => {
    expect(bill.owed.has('E')).toBe(false);
  });

  it('supports "rest equally among", exact and shares items, tip and discount', () => {
    const r = computeItemizedBill({
      items: [
        { id: 'w', name: 'Wine', qty: 1, unitMinor: 100000, rule: { type: 'shares', shares: { A: 2, B: 1, C: 1 } } },
        { id: 's', name: 'Starter', qty: 1, unitMinor: 30000, rule: { type: 'exact', amounts: { A: 10000, C: 20000 } } },
      ],
      rest: { amountMinor: 9001, memberIds: ['B', 'C', 'D'] },
      tipMinor: 4000,
      discountMinor: 2000,
    });
    expect(r.owed.get('A')).toBe(50000 + 10000 + 1000 - 500);
    expect(sum(r.owed.values())).toBe(r.totalMinor);
    expect(r.totalMinor).toBe(100000 + 30000 + 9001 + 4000 - 2000);
  });

  it('rejects an item nobody shared', () => {
    expect(() =>
      computeItemizedBill({ items: [{ id: 'x', name: 'Fries', qty: 1, unitMinor: 100, rule: { type: 'equal', memberIds: [] } }] }),
    ).toThrow(/Fries/);
  });
});

describe('computeExpenseShares', () => {
  it('builds paid/owed rows for a simple trip expense with some participants', () => {
    const rows = computeExpenseShares({
      amountMinor: 90000,
      mode: 'simple',
      splitType: 'equal',
      splitValues: {},
      participantMemberIds: ['A', 'B', 'C'],
      paidBy: { A: 90000 },
      chargesMinor: 0,
      tipMinor: 0,
      discountMinor: 0,
      restMinor: 0,
      restMemberIds: [],
    });
    expect(rows).toEqual([
      { memberId: 'A', paidMinor: 90000, owedMinor: 30000 },
      { memberId: 'B', paidMinor: 0, owedMinor: 30000 },
      { memberId: 'C', paidMinor: 0, owedMinor: 30000 },
    ]);
  });

  it('refuses an itemized bill that does not add up', () => {
    expect(() =>
      computeExpenseShares(
        {
          amountMinor: 50000,
          mode: 'itemized',
          splitType: null,
          splitValues: {},
          participantMemberIds: ['A'],
          paidBy: { A: 50000 },
          chargesMinor: 0,
          tipMinor: 0,
          discountMinor: 0,
          restMinor: 0,
          restMemberIds: [],
        },
        [{ id: 'i', name: 'Thali', qty: 1, unitMinor: 40000, rule: { type: 'equal', memberIds: ['A'] } }],
      ),
    ).toThrow(/add up/);
  });
});
