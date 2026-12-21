import { describe, expect, it } from 'vitest';
import {
  allocate,
  computeSimpleSplit,
  DomainError,
  formatMoney,
  parseAmount,
  spokenMoney,
  sum,
  toDecimalString,
  validatePayers,
} from '../src';

const total = (m: Map<string, number>) => sum(m.values());

describe('money', () => {
  it('parses typed amounts into paise', () => {
    expect(parseAmount('1,234.50')).toBe(123450);
    expect(parseAmount('₹ 99')).toBe(9900);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('Rs. 40')).toBe(4000);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('formats with Indian grouping', () => {
    expect(formatMoney(12345650)).toBe('₹1,23,456.50');
    expect(formatMoney(45000)).toBe('₹450');
    expect(toDecimalString(45005)).toBe('450.05');
    expect(spokenMoney(45050)).toBe('450 rupees 50 paise');
  });

  it('allocate always adds up exactly, for many random cases', () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let i = 0; i < 2000; i++) {
      const t = Math.floor(rnd() * 10_000_000);
      const n = 1 + Math.floor(rnd() * 12);
      const weights = Array.from({ length: n }, () => Math.floor(rnd() * 10) + 1);
      const parts = allocate(t, weights);
      expect(sum(parts)).toBe(t);
      parts.forEach((p) => expect(Number.isInteger(p)).toBe(true));
    }
  });

  it('gives the extra paisa to the earliest people deterministically', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
  });
});

describe('simple splits', () => {
  it('equal', () => {
    const r = computeSimpleSplit(100000, { type: 'equal', memberIds: ['a', 'b', 'c'] });
    expect([...r.values()]).toEqual([33334, 33333, 33333]);
    expect(total(r)).toBe(100000);
  });

  it('exact must match the total', () => {
    expect(total(computeSimpleSplit(1000, { type: 'exact', amounts: { a: 600, b: 400 } }))).toBe(1000);
    expect(() => computeSimpleSplit(1000, { type: 'exact', amounts: { a: 600, b: 300 } })).toThrow(DomainError);
  });

  it('percent must add to 100', () => {
    const r = computeSimpleSplit(99999, { type: 'percent', percents: { a: 50, b: 25, c: 25 } });
    expect(total(r)).toBe(99999);
    expect(() => computeSimpleSplit(1000, { type: 'percent', percents: { a: 50, b: 40 } })).toThrow(/100%/);
  });

  it('shares', () => {
    const r = computeSimpleSplit(90000, { type: 'shares', shares: { couple: 2, single: 1 } });
    expect(r.get('couple')).toBe(60000);
    expect(r.get('single')).toBe(30000);
  });

  it('adjustment: equal split then +/-', () => {
    const r = computeSimpleSplit(100000, { type: 'adjustment', memberIds: ['a', 'b'], adjustments: { a: 20000 } });
    expect(r.get('a')).toBe(60000);
    expect(r.get('b')).toBe(40000);
  });

  it('payers must add to the total', () => {
    expect(() => validatePayers(1000, { a: 500 })).toThrow(/Paid amounts/);
    expect(validatePayers(1000, { a: 500, b: 500 }).size).toBe(2);
  });
});
