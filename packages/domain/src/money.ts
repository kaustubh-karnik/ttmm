/**
 * Money is always an integer number of minor units (paise for INR).
 * Never use floats for stored amounts.
 */
export type Minor = number;
export type MemberId = string;

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export function assertMinor(value: number, label = 'amount'): asserts value is Minor {
  if (!Number.isSafeInteger(value)) {
    throw new DomainError('invalid_amount', `${label} must be a whole number of paise, got ${value}`);
  }
}

/**
 * Parse a user-typed amount ("1,234.50", "₹ 99", "12.5") into paise.
 * Returns null for anything that isn't a clean non-negative amount with at most 2 decimals.
 */
export function parseAmount(input: string): Minor | null {
  const cleaned = input.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole = '0', frac = ''] = cleaned.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Paise → "1234.50" (plain decimal string, used for UPI `am` and inputs). */
export function toDecimalString(minor: Minor): string {
  assertMinor(minor);
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Paise → "₹1,23,456.50" with Indian digit grouping. Drops ".00" for whole amounts. */
export function formatMoney(minor: Minor, currency = 'INR', locale = 'en-IN'): string {
  assertMinor(minor);
  const whole = minor % 100 === 0;
  const key = `${locale}|${currency}|${whole}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    });
    formatters.set(key, fmt);
  }
  return fmt.format(minor / 100);
}

/** Spoken form for screen readers: "450 rupees 50 paise". */
export function spokenMoney(minor: Minor): string {
  const abs = Math.abs(minor);
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  const r = `${rupees.toLocaleString('en-IN')} ${rupees === 1 ? 'rupee' : 'rupees'}`;
  return paise ? `${r} ${paise} paise` : r;
}

export function sum(values: Iterable<Minor>): Minor {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/**
 * Split `total` into integer parts proportional to `weights` using the largest-remainder
 * method, so the parts always add up to exactly `total`.
 * Ties are broken by input order, which keeps results deterministic on every device.
 * Works for negative totals too (used for discounts).
 */
export function allocate(total: Minor, weights: readonly number[]): Minor[] {
  assertMinor(total, 'total');
  if (weights.length === 0) {
    if (total !== 0) throw new DomainError('no_people', 'Nobody to split this amount between');
    return [];
  }
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new DomainError('invalid_weight', 'Split weights must be zero or positive');
  }
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum === 0) throw new DomainError('invalid_weight', 'Split weights add up to zero');

  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const exact = weights.map((w) => (abs * w) / weightSum);
  const parts = exact.map((x) => Math.floor(x));
  let remaining = abs - parts.reduce((a, b) => a + b, 0);

  const order = exact
    .map((x, i) => ({ i, rem: x - Math.floor(x) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; remaining > 0; k = (k + 1) % order.length) {
    const entry = order[k]!;
    parts[entry.i]! += 1;
    remaining -= 1;
  }
  return parts.map((p) => p * sign);
}

/** Split equally between `ids` (in the given order). */
export function allocateEqually(total: Minor, ids: readonly MemberId[]): Map<MemberId, Minor> {
  const parts = allocate(total, ids.map(() => 1));
  return new Map(ids.map((id, i) => [id, parts[i]!]));
}

/** Add `delta` map into `target` map. */
export function addInto(target: Map<MemberId, Minor>, delta: Map<MemberId, Minor>): void {
  for (const [id, v] of delta) target.set(id, (target.get(id) ?? 0) + v);
}
