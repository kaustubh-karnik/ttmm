import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  dayNumber,
  expenseTitle,
  billBreakdownText,
  groupSummaryText,
  isValidUpiId,
  netBalances,
  pairwiseDebts,
  parsePayQuery,
  parseReceiptText,
  payPageUrl,
  simplifyDebts,
  sum,
  upiIntentUrl,
  whatsappUrl,
  type ExpenseForBalance,
} from '../src';

const exp = (id: string, rows: [string, number, number][]): ExpenseForBalance => ({
  id,
  shares: rows.map(([memberId, paidMinor, owedMinor]) => ({ memberId, paidMinor, owedMinor })),
});

describe('balances and simplify', () => {
  const expenses = [
    exp('hotel', [['A', 300000, 100000], ['B', 0, 100000], ['C', 0, 100000]]),
    exp('lunch', [['B', 90000, 30000], ['C', 0, 30000], ['D', 0, 30000]]),
    exp('cab', [['C', 40000, 20000], ['D', 0, 20000]]),
  ];

  it('net balances sum to zero', () => {
    const net = netBalances(expenses, []);
    expect(sum(net.values())).toBe(0);
    expect(net.get('A')).toBe(200000);
    expect(net.get('D')).toBe(-50000);
  });

  it('pairwise debts follow who paid for what', () => {
    const debts = pairwiseDebts(expenses, []);
    expect(debts).toContainEqual({ from: 'C', to: 'A', amountMinor: 100000 });
    expect(debts).toContainEqual({ from: 'D', to: 'B', amountMinor: 30000 });
  });

  it('simplify keeps everyone net position and uses at most n-1 payments', () => {
    const net = netBalances(expenses, []);
    const plan = simplifyDebts(net);
    expect(plan.length).toBeLessThanOrEqual(net.size - 1);
    const after = new Map(net);
    for (const d of plan) {
      after.set(d.from, after.get(d.from)! + d.amountMinor);
      after.set(d.to, after.get(d.to)! - d.amountMinor);
    }
    for (const v of after.values()) expect(v).toBe(0);
  });

  it('settlements reduce what is owed', () => {
    const settled = [{ fromMemberId: 'D', toMemberId: 'B', amountMinor: 30000 }];
    expect(pairwiseDebts(expenses, settled).find((d) => d.from === 'D' && d.to === 'B')).toBeUndefined();
    expect(netBalances(expenses, settled).get('D')).toBe(-20000);
  });
});

describe('trip days', () => {
  it('numbers days from the trip start', () => {
    expect(dayNumber('2026-12-24', '2026-12-22')).toBe(3);
    expect(dayNumber('2026-12-21', '2026-12-22')).toBeNull();
    expect(expenseTitle('Hotel lunch', 3)).toBe('Day 3 · Hotel lunch');
  });

  it('groups expenses by day with totals and filters by person', () => {
    const e = (id: string, date: string, amt: number, who: string[], day?: number) => ({
      id,
      description: id,
      date,
      dayNumber: day ?? null,
      amountMinor: amt,
      participantMemberIds: who,
      paidByMemberIds: [who[0]!],
    });
    const list = [e('cab', '2026-12-22', 500, ['A', 'B']), e('lunch', '2026-12-24', 900, ['B', 'C']), e('snacks', '2026-12-22', 100, ['C'], 3)];
    const t = buildTimeline(list, '2026-12-22');
    expect(t.map((s) => [s.day, s.totalMinor])).toEqual([
      [3, 1000],
      [1, 500],
    ]);
    expect(buildTimeline(list, '2026-12-22', { memberId: 'A' }).flatMap((s) => s.expenses.map((x) => x.id))).toEqual(['cab']);
  });
});

describe('UPI and sharing', () => {
  const pay = { pa: 'Kaustubh@OKAXIS', pn: 'Kaustubh K', amountMinor: 45050, note: 'TTMM Goa Trip' };

  it('validates UPI IDs', () => {
    expect(isValidUpiId('kaustubh@okaxis')).toBe(true);
    expect(isValidUpiId('9876543210@ybl')).toBe(true);
    expect(isValidUpiId('not-an-id')).toBe(false);
  });

  it('builds an encoded upi:// intent', () => {
    expect(upiIntentUrl(pay)).toBe('upi://pay?pa=kaustubh%40okaxis&pn=Kaustubh%20K&am=450.50&cu=INR&tn=TTMM%20Goa%20Trip');
  });

  it('round-trips through the /pay page link', () => {
    const url = new URL(payPageUrl('https://ttmmapp.tech/', pay));
    expect(url.pathname).toBe('/pay');
    expect(parsePayQuery(url.search)).toEqual({ pa: 'kaustubh@okaxis', pn: 'Kaustubh K', amountMinor: 45050, note: 'TTMM Goa Trip' });
  });

  it('writes a WhatsApp summary with pay links', () => {
    const members = new Map([
      ['A', { id: 'A', name: 'Kaustubh', upiId: 'kaustubh@okaxis' }],
      ['B', { id: 'B', name: 'Rohan' }],
    ]);
    const text = groupSummaryText({ groupName: 'Goa Trip', origin: 'https://ttmmapp.tech', members }, [{ from: 'B', to: 'A', amountMinor: 45000 }], 180000);
    expect(text).toContain('Rohan → Kaustubh: *₹450*');
    expect(text).toContain('https://ttmmapp.tech/pay?pa=kaustubh%40okaxis');
    // Not wa.me: its redirect breaks emoji.
    const url = new URL(whatsappUrl(text));
    expect(url.origin + url.pathname).toBe('https://api.whatsapp.com/send');
    expect(url.searchParams.get('text')).toBe(text);
    expect(url.searchParams.get('text')).toContain('🧾');
    expect(new URL(whatsappUrl(text, '+91 98765 43210')).searchParams.get('phone')).toBe('919876543210');
  });
});

describe('receipt parsing', () => {
  it('reads items, quantities, tax and total from OCR text', () => {
    const r = parseReceiptText(`
      HOTEL SAGAR  GSTIN 27ABCDE1234F1Z5
      Table 4   Bill No 1182
      Paneer Tikka            320.00
      2 x Butter Naan          120.00
      Masala Lassi 3 @ 60     180.00
      Sub Total               620.00
      CGST 2.5%                15.50
      SGST 2.5%                15.50
      Discount                -20.00
      Grand Total             631.00
      Thank you visit again
    `);
    expect(r.items).toEqual([
      { name: 'Paneer Tikka', qty: 1, unitMinor: 32000, lineMinor: 32000 },
      { name: 'Butter Naan', qty: 2, unitMinor: 6000, lineMinor: 12000 },
      { name: 'Masala Lassi', qty: 3, unitMinor: 6000, lineMinor: 18000 },
    ]);
    expect(r.chargesMinor).toBe(3100);
    expect(r.discountMinor).toBe(2000);
    expect(r.totalMinor).toBe(63100);
  });
});

describe('receipt from a scanned photo', () => {
  it('reads the items, quantities, GST lines and grand total of a typical Indian restaurant bill', () => {
    // The text the on-device reader returned for a printed test receipt.
    const text = `SPICE ROUTE CAFE, PANAJI
GSTIN 30ABCDE1234F1Z5
Bill No: 4821      Table: 7
----------------------------------
Paneer Tikka            2 x 280.00
Butter Naan             4 x  60.00
Dal Makhani                 320.00
Masala Chaas            3 x  80.00
Gulab Jamun                 150.00
----------------------------------
Sub Total                  1510.00
CGST 2.5%                    37.75
SGST 2.5%                    37.75
Grand Total                1585.50
Thank you! Visit again`;
    const r = parseReceiptText(text);
    expect(r.items.map((i) => [i.name, i.qty, i.unitMinor])).toEqual([
      ['Paneer Tikka', 2, 28000],
      ['Butter Naan', 4, 6000],
      ['Dal Makhani', 1, 32000],
      ['Masala Chaas', 3, 8000],
      ['Gulab Jamun', 1, 15000],
    ]);
    expect(r.chargesMinor).toBe(7550);
    expect(r.totalMinor).toBe(158550);
    expect(r.items.reduce((a, i) => a + i.lineMinor, 0) + r.chargesMinor).toBe(r.totalMinor);
  });
});

describe('bill text for WhatsApp', () => {
  it('shows each person’s working, and skips the sum when there is only one line', () => {
    const members = new Map([
      ['K', { id: 'K', name: 'Kaustubh' }],
      ['R', { id: 'R', name: 'Rohan' }],
      ['A', { id: 'A', name: 'Aditi' }],
    ]);
    const text = billBreakdownText(
      { groupName: 'Goa trip', origin: 'https://ttmmapp.tech', members },
      'Day 3 · Hotel lunch',
      130500,
      ['K'],
      new Map([
        ['R', [{ kind: 'item', label: 'Pizza (1/3)', amountMinor: 22500 }, { kind: 'charges', label: 'Tax & charges (1/4)', amountMinor: 3000 }]],
        ['A', [{ kind: 'item', label: 'Dessert', amountMinor: 15000 }]],
        ['K', [{ kind: 'rest', label: 'Share', amountMinor: 40500 }]],
      ]),
    );
    expect(text).toContain('*Day 3 · Hotel lunch* — ₹1,305');
    expect(text).toContain('Paid by Kaustubh');
    expect(text).toContain('• *Rohan*: Pizza (1/3) ₹225 + Tax & charges (1/4) ₹30 = *₹255*');
    expect(text).toContain('• *Aditi*: *₹150* (Dessert)');
    expect(text).toContain('• *Kaustubh*: *₹405*');
  });
});
