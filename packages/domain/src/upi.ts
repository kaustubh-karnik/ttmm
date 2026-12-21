import { toDecimalString, type Minor } from './money';

/** UPI IDs look like name@bank (e.g. kaustubh@okaxis, 98xxxxxx@ybl). */
const UPI_ID = /^[a-zA-Z0-9][a-zA-Z0-9.\-_]{1,255}@[a-zA-Z][a-zA-Z0-9.\-]{1,63}$/;

export function isValidUpiId(value: string): boolean {
  return UPI_ID.test(value.trim());
}

export function normalizeUpiId(value: string): string {
  return value.trim().toLowerCase();
}

export interface UpiPayment {
  /** Payee UPI ID */
  pa: string;
  /** Payee name */
  pn: string;
  amountMinor: Minor;
  /** Transaction note, shown in the payer's UPI app. */
  note?: string;
  currency?: 'INR';
}

function query(p: UpiPayment): string {
  if (!isValidUpiId(p.pa)) throw new Error('Invalid UPI ID');
  if (!(p.amountMinor > 0)) throw new Error('Amount must be more than ₹0');
  const params: [string, string][] = [
    ['pa', normalizeUpiId(p.pa)],
    ['pn', p.pn.trim().slice(0, 50)],
    ['am', toDecimalString(p.amountMinor)],
    ['cu', p.currency ?? 'INR'],
  ];
  if (p.note) params.push(['tn', p.note.trim().slice(0, 80)]);
  return params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/** `upi://pay?...` — opens the UPI app chooser on Android; also the payload for the QR code. */
export function upiIntentUrl(p: UpiPayment): string {
  return `upi://pay?${query(p)}`;
}

/**
 * Link to TTMM's public /pay page. WhatsApp doesn't make `upi://` links clickable,
 * so shared messages point here; the page shows a Pay button and a QR code.
 */
export function payPageUrl(origin: string, p: UpiPayment): string {
  return `${origin.replace(/\/$/, '')}/pay?${query(p)}`;
}

/** Read a /pay page query string back into a payment (returns null if anything is off). */
export function parsePayQuery(search: string): UpiPayment | null {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const pa = q.get('pa') ?? '';
  const am = q.get('am') ?? '';
  if (!isValidUpiId(pa) || !/^\d+(\.\d{1,2})?$/.test(am)) return null;
  const [w = '0', f = ''] = am.split('.');
  const amountMinor = Number(w) * 100 + Number(f.padEnd(2, '0'));
  if (!(amountMinor > 0)) return null;
  return { pa, pn: q.get('pn') ?? '', amountMinor, note: q.get('tn') ?? undefined };
}
