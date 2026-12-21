import type { Minor } from './money';

/**
 * Turn OCR text from a restaurant/shop bill into editable line items.
 * Heuristic on purpose: the user always reviews the result before it is used.
 */
export interface ParsedReceiptItem {
  name: string;
  qty: number;
  unitMinor: Minor;
  lineMinor: Minor;
}

export interface ParsedReceipt {
  items: ParsedReceiptItem[];
  /** Tax + service charge lines added together. */
  chargesMinor: Minor;
  discountMinor: Minor;
  /** "Grand total"/"Total" if found. */
  totalMinor: Minor | null;
  /** Lines with a price we couldn't classify, shown to the user. */
  unmatched: string[];
}

const PRICE_AT_END = /(-?)\s*(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:[.,](\d{1,2}))?\s*$/i;
const CHARGE = /\b(c?gst|sgst|igst|utgst|vat|tax|service\s*(charge|chg|tax)|s\.?\s*c\.?|packing|delivery|surcharge|cess)\b/i;
const DISCOUNT = /\b(discount|disc|offer|promo|coupon|savings?)\b/i;
const TOTAL = /\b(grand\s*total|net\s*(total|amount|payable)|total\s*(amount|payable|due)?|amount\s*payable|bill\s*amount)\b/i;
const SUBTOTAL = /\b(sub\s*-?\s*total|item\s*total|gross)\b/i;
const NOISE = /\b(table|tbl|bill\s*no|invoice|gstin|fssai|date|time|cashier|server|steward|kot|pax|thank|visit|phone|ph\.?|mob|www\.|cash|card|upi|paid|change|round\s*off|qty|rate|amount)\b/i;
// "2 x Paneer Tikka", "2 Paneer Tikka", "Paneer Tikka 2 x 180", "Paneer Tikka 2 180.00"
const QTY_PREFIX = /^(\d{1,2})\s*(?:x|×|\*)?\s+(.+)$/i;
const QTY_TIMES_UNIT = /^(.*?)\s+(\d{1,2})\s*(?:x|×|\*|@)$/i;
const QTY_RATE_SUFFIX =/^(.*?)\s+(\d{1,2})\s*(?:x|×|\*|@)?\s*(\d+(?:[.,]\d{1,2})?)\s*$/i;

function toMinor(whole: string, frac?: string): Minor {
  return Number(whole.replace(/,/g, '')) * 100 + Number((frac ?? '').padEnd(2, '0').slice(0, 2));
}

function cleanName(s: string): string {
  return s
    .replace(/[|_~^`"]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.\-:*]+|[\s.\-:*]+$/g, '')
    .trim();
}

export function parseReceiptText(text: string): ParsedReceipt {
  const out: ParsedReceipt = { items: [], chargesMinor: 0, discountMinor: 0, totalMinor: null, unmatched: [] };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length < 3) continue;
    const m = PRICE_AT_END.exec(line);
    if (!m) continue;
    const amount = toMinor(m[2]!, m[3]);
    if (amount === 0) continue;
    const label = line.slice(0, m.index).trim();

    if (TOTAL.test(label) && !SUBTOTAL.test(label)) {
      out.totalMinor = amount; // last "total" wins (grand total is usually printed last)
      continue;
    }
    if (SUBTOTAL.test(label)) continue;
    if (DISCOUNT.test(label) || m[1] === '-') {
      out.discountMinor += amount;
      continue;
    }
    if (CHARGE.test(label)) {
      out.chargesMinor += amount;
      continue;
    }
    if (NOISE.test(label) || !/[a-z]{2,}/i.test(label)) {
      out.unmatched.push(line);
      continue;
    }

    let name = label;
    let qty = 1;
    let lineAmount = amount;
    const qx = QTY_TIMES_UNIT.exec(label);
    const qr = QTY_RATE_SUFFIX.exec(label);
    if (qx && Number(qx[2]) > 0) {
      // "Lassi 3 x 60" — the printed price is the unit price.
      name = qx[1]!;
      qty = Number(qx[2]);
      lineAmount = amount * qty;
    } else if (qr && Number(qr[2]) > 0) {
      name = qr[1]!;
      qty = Number(qr[2]);
    } else {
      const qp = QTY_PREFIX.exec(label);
      if (qp && Number(qp[1]) > 0) {
        qty = Number(qp[1]);
        name = qp[2]!;
      }
    }
    name = cleanName(name);
    if (!name) {
      out.unmatched.push(line);
      continue;
    }
    // Derive the unit price when the line amount divides evenly; otherwise keep it as one line.
    const divides = lineAmount % qty === 0;
    out.items.push({
      name,
      qty: divides ? qty : 1,
      unitMinor: divides ? lineAmount / qty : lineAmount,
      lineMinor: lineAmount,
    });
  }
  return out;
}
