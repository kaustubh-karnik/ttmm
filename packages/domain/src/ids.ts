/**
 * UUIDv7: time-ordered, so rows created offline sort by creation time and keep
 * their id when they reach the server. Works in browsers and Node 20+.
 */
export function uuidv7(now: number = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let ts = BigInt(now);
  for (let i = 5; i >= 0; i--) {
    b[i] = Number(ts & 0xffn);
    ts >>= 8n;
  }
  b[6] = (b[6]! & 0x0f) | 0x70; // version 7
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The id of an `expense_shares` row: derived from the expense and member, so the share a
 * phone works out offline and the one the server stores are the same row (no duplicates).
 */
export function shareId(expenseId: string, memberId: string): string {
  const a = expenseId.replace(/-/g, '');
  const b = memberId.replace(/-/g, '');
  const x = Array.from({ length: 32 }, (_, i) => (parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)).toString(16));
  x[12] = '8'; // version 8: custom
  x[16] = ((parseInt(x[16]!, 16) & 0x3) | 0x8).toString(16);
  const h = x.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
