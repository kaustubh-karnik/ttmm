import type { Debt } from './balances';
import type { BreakdownLine } from './itemized';
import { formatMoney, type MemberId, type Minor } from './money';
import { payPageUrl } from './upi';

/** Plain-text messages for WhatsApp. WhatsApp renders *bold* and _italic_. */

export interface ShareMember {
  id: MemberId;
  name: string;
  upiId?: string | null;
}

export interface ShareContext {
  groupName: string;
  currency?: string;
  /** e.g. https://ttmmapp.tech — used for /pay links. */
  origin: string;
  members: ReadonlyMap<MemberId, ShareMember>;
}

const name = (ctx: ShareContext, id: MemberId) => ctx.members.get(id)?.name ?? 'Someone';
const money = (ctx: ShareContext, v: Minor) => formatMoney(v, ctx.currency ?? 'INR');

function payLine(ctx: ShareContext, d: Debt): string | null {
  const payee = ctx.members.get(d.to);
  if (!payee?.upiId) return null;
  return `   Pay ${name(ctx, d.to)}: ${payPageUrl(ctx.origin, {
    pa: payee.upiId,
    pn: payee.name,
    amountMinor: d.amountMinor,
    note: `TTMM ${ctx.groupName}`,
  })}`;
}

/** Whole group: who pays whom. */
export function groupSummaryText(ctx: ShareContext, debts: readonly Debt[], totalSpentMinor: Minor): string {
  const lines = [`*${ctx.groupName}* — settle up 🧾`, `Total spent: ${money(ctx, totalSpentMinor)}`, ''];
  if (debts.length === 0) {
    lines.push('Everyone is settled up ✅');
  } else {
    for (const d of debts) {
      lines.push(`• ${name(ctx, d.from)} → ${name(ctx, d.to)}: *${money(ctx, d.amountMinor)}*`);
      const p = payLine(ctx, d);
      if (p) lines.push(p);
    }
  }
  lines.push('', '_Split with TTMM — Tu Tera, Main Mera_');
  return lines.join('\n');
}

/** One person's total: what they owe and to whom. */
export function personTotalText(ctx: ShareContext, member: MemberId, debts: readonly Debt[]): string {
  const owes = debts.filter((d) => d.from === member);
  const owed = debts.filter((d) => d.to === member);
  const lines = [`*${ctx.groupName}* — ${name(ctx, member)}'s total`, ''];
  if (owes.length === 0 && owed.length === 0) lines.push('All settled up ✅');
  for (const d of owes) {
    lines.push(`• Pays ${name(ctx, d.to)}: *${money(ctx, d.amountMinor)}*`);
    const p = payLine(ctx, d);
    if (p) lines.push(p);
  }
  for (const d of owed) lines.push(`• Gets back from ${name(ctx, d.from)}: *${money(ctx, d.amountMinor)}*`);
  lines.push('', '_Split with TTMM — Tu Tera, Main Mera_');
  return lines.join('\n');
}

/** A single bill with each person's breakdown ("Rohan: Beer ₹180 + Pizza (1/3) ₹225 + Tax ₹40 = ₹445"). */
export function billBreakdownText(
  ctx: ShareContext,
  title: string,
  totalMinor: Minor,
  paidBy: readonly MemberId[],
  breakdown: ReadonlyMap<MemberId, readonly BreakdownLine[]>,
): string {
  const lines = [`*${title}* — ${money(ctx, totalMinor)}`, `Paid by ${paidBy.map((id) => name(ctx, id)).join(', ')}`, ''];
  for (const [id, parts] of breakdown) {
    const total = parts.reduce((a, l) => a + l.amountMinor, 0);
    const detail = parts
      .map((l) => `${l.label} ${l.amountMinor < 0 ? '−' : ''}${money(ctx, Math.abs(l.amountMinor))}`)
      .join(' + ');
    if (parts.length === 1) {
      // One line needs no sum: '• *Rohan*: *₹435*', or '• *Aditi*: *₹150* (Dessert)' for a single item.
      const only = parts[0]!;
      lines.push(`• *${name(ctx, id)}*: *${money(ctx, total)}*${only.kind === 'item' ? ` (${only.label})` : ''}`);
    } else {
      lines.push(`• *${name(ctx, id)}*: ${detail} = *${money(ctx, total)}*`);
    }
  }
  lines.push('', '_Split with TTMM — Tu Tera, Main Mera_');
  return lines.join('\n');
}

/**
 * Opens WhatsApp or WhatsApp Web with the text filled in. Goes straight to api.whatsapp.com:
 * wa.me redirects there too, but turns emoji such as 🧾 into "�" on the way.
 */
export function whatsappUrl(text: string, phone?: string): string {
  const to = phone ? `phone=${phone.replace(/\D/g, '')}&` : '';
  return `https://api.whatsapp.com/send?${to}text=${encodeURIComponent(text)}`;
}
