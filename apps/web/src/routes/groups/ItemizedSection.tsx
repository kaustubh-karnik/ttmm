import {
  computeItemizedBill,
  DomainError,
  formatMoney,
  lineAmount,
  parseAmount,
  toDecimalString,
  type BillItem,
  type ItemizedResult,
  type ParsedReceipt,
} from '@ttmm/domain';
import { Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ExpenseItemLocal, ExpenseItemSplitLocal, ExpenseLocal, MemberLocal } from '@/data/db';
import type { GroupModel } from '@/data/group';
import { newId, type Change } from '@/data/repo';
import { PersonToggle, Segmented } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ReceiptScan } from './ReceiptScan';

/**
 * Item-by-item bills: every line has its own people and rule (pizza for three, beer for two,
 * dessert for one). Tax, tip and discount are split equally among everyone on the bill.
 * Everything is worked out with the shared domain code, so the preview matches the server.
 */

export type ItemRuleType = 'equal' | 'exact' | 'shares';

export interface ItemDraft {
  id: string;
  name: string;
  qty: string;
  price: string;
  rule: ItemRuleType;
  members: string[];
  /** Exact amounts (₹) or share counts, per member. */
  values: Record<string, string>;
}

export interface BillDraft {
  items: ItemDraft[];
  charges: string;
  tip: string;
  discount: string;
  rest: string;
  restMembers: string[];
  showRest: boolean;
}

const money = (minor: number) => (minor ? toDecimalString(minor).replace(/\.00$/, '') : '');

export function emptyItem(members: string[]): ItemDraft {
  return { id: newId(), name: '', qty: '1', price: '', rule: 'equal', members, values: {} };
}

export function emptyBill(members: string[]): BillDraft {
  return { items: [emptyItem(members)], charges: '', tip: '', discount: '', rest: '', restMembers: members, showRest: false };
}

export function draftFromRows(e: ExpenseLocal, items: ExpenseItemLocal[], splits: ExpenseItemSplitLocal[], everyone: string[]): BillDraft {
  const live = items.filter((i) => !i.deleted).sort((a, b) => a.position - b.position);
  return {
    items: live.length
      ? live.map((i) => {
          const mine = splits.filter((s) => s.itemId === i.id && !s.deleted);
          return {
            id: i.id,
            name: i.name,
            qty: String(i.qty),
            price: money(i.unitMinor),
            rule: i.splitType,
            members: mine.map((s) => s.memberId),
            values: Object.fromEntries(mine.map((s) => [s.memberId, s.value === null ? '' : i.splitType === 'exact' ? money(s.value) : String(s.value)])),
          };
        })
      : [emptyItem(everyone)],
    charges: money(e.chargesMinor),
    tip: money(e.tipMinor),
    discount: money(e.discountMinor),
    rest: money(e.restMinor),
    restMembers: e.restMemberIds.length ? e.restMemberIds : everyone,
    showRest: e.restMinor > 0,
  };
}

/** Items from a scanned receipt replace the empty rows; charges and discount are filled in. */
export function draftFromReceipt(current: BillDraft, r: ParsedReceipt, everyone: string[]): BillDraft {
  const kept = current.items.filter((i) => i.name.trim() || i.price.trim());
  return {
    ...current,
    items: [
      ...kept,
      ...r.items.map((it) => ({ ...emptyItem(everyone), name: it.name.slice(0, 80), qty: String(it.qty), price: money(it.unitMinor) })),
    ],
    charges: r.chargesMinor ? money(r.chargesMinor) : current.charges,
    discount: r.discountMinor ? money(r.discountMinor) : current.discount,
  };
}

const amountOr0 = (v: string) => (v.trim() ? parseAmount(v) : 0);

export interface BillCheck {
  result: ItemizedResult | null;
  error: string | null;
  extras: { chargesMinor: number; tipMinor: number; discountMinor: number; restMinor: number; restMemberIds: string[] };
}

/** Turn the form into a bill and work it out. Errors are in plain words with the item's name. */
export function evaluateBill(d: BillDraft): BillCheck {
  const charges = amountOr0(d.charges);
  const tip = amountOr0(d.tip);
  const discount = amountOr0(d.discount);
  const rest = d.showRest ? amountOr0(d.rest) : 0;
  const extras = { chargesMinor: charges ?? 0, tipMinor: tip ?? 0, discountMinor: discount ?? 0, restMinor: rest ?? 0, restMemberIds: d.showRest && rest ? d.restMembers : [] };
  if (charges === null || tip === null || discount === null || rest === null) return { result: null, error: 'Check the tax, tip and discount amounts', extras };

  const items: BillItem[] = [];
  for (const [n, it] of d.items.entries()) {
    const label = it.name.trim() || `Item ${n + 1}`;
    if (!it.name.trim() && !it.price.trim()) continue; // a blank row is ignored
    const qty = Number(it.qty || '1');
    const unit = parseAmount(it.price);
    if (!it.name.trim()) return { result: null, error: `Name item ${n + 1}`, extras };
    if (!(qty > 0) || qty > 999) return { result: null, error: `${label}: check the quantity`, extras };
    if (unit === null) return { result: null, error: `${label}: enter its price`, extras };
    if (it.members.length === 0) return { result: null, error: `${label}: pick who had it`, extras };
    let rule: BillItem['rule'];
    if (it.rule === 'equal') rule = { type: 'equal', memberIds: it.members };
    else if (it.rule === 'exact') {
      const amounts: Record<string, number> = {};
      for (const id of it.members) {
        const v = amountOr0(it.values[id] ?? '');
        if (v === null) return { result: null, error: `${label}: check the amounts`, extras };
        amounts[id] = v;
      }
      const line = lineAmount({ qty, unitMinor: unit });
      const sum = Object.values(amounts).reduce((a, b) => a + b, 0);
      if (sum !== line) return { result: null, error: `${label}: amounts add up to ${formatMoney(sum)}, not ${formatMoney(line)}`, extras };
      rule = { type: 'exact', amounts };
    } else {
      const shares: Record<string, number> = {};
      for (const id of it.members) {
        const raw = (it.values[id] ?? '').trim();
        if (raw && !/^\d+$/.test(raw)) return { result: null, error: `${label}: shares must be whole numbers`, extras };
        shares[id] = raw ? Number(raw) : 1;
      }
      rule = { type: 'shares', shares };
    }
    items.push({ id: it.id, name: it.name.trim(), qty, unitMinor: unit, rule });
  }
  if (items.length === 0 && !rest) return { result: null, error: 'Add at least one item', extras };
  if (d.showRest && rest && d.restMembers.length === 0) return { result: null, error: 'Pick who shares the rest of the bill', extras };

  try {
    const result = computeItemizedBill({
      items,
      rest: rest ? { amountMinor: rest, memberIds: d.restMembers } : null,
      chargesMinor: extras.chargesMinor,
      tipMinor: extras.tipMinor,
      discountMinor: extras.discountMinor,
    });
    return { result, error: null, extras };
  } catch (e) {
    return { result: null, error: e instanceof DomainError ? e.message : 'This bill doesn’t add up', extras };
  }
}

/** Rows to write: items and their per-person splits, removing what was taken out. */
export function billChanges(
  d: BillDraft,
  expense: { id: string; groupId: string },
  previous: { items: ExpenseItemLocal[]; splits: ExpenseItemSplitLocal[] },
): Change[] {
  const { id: expenseId, groupId } = expense;
  const out: Change[] = [];
  const used = d.items.filter((i) => i.name.trim() || i.price.trim());
  const keepItems = new Set(used.map((i) => i.id));
  for (const old of previous.items) {
    if (old.deleted || keepItems.has(old.id)) continue;
    for (const s of previous.splits) if (s.itemId === old.id && !s.deleted) out.push({ entity: 'expense_item_splits', remove: { id: s.id, groupId } });
    out.push({ entity: 'expense_items', remove: { id: old.id, groupId } });
  }
  used.forEach((it, position) => {
    out.push({
      entity: 'expense_items',
      row: { id: it.id, groupId, expenseId, name: it.name.trim(), qty: Number(it.qty || '1'), unitMinor: parseAmount(it.price) ?? 0, splitType: it.rule, position },
    });
    const oldSplits = previous.splits.filter((s) => s.itemId === it.id && !s.deleted);
    for (const s of oldSplits) if (!it.members.includes(s.memberId)) out.push({ entity: 'expense_item_splits', remove: { id: s.id, groupId } });
    for (const memberId of it.members) {
      const raw = (it.values[memberId] ?? '').trim();
      const value = it.rule === 'equal' ? null : it.rule === 'exact' ? (amountOr0(raw) ?? 0) : raw ? Number(raw) : 1;
      const existing = oldSplits.find((s) => s.memberId === memberId);
      out.push({ entity: 'expense_item_splits', row: { id: existing?.id ?? newId(), groupId, expenseId, itemId: it.id, memberId, value } });
    }
  });
  return out;
}

/** Removing every item and split (when a bill is switched back to a simple split). */
export function clearBillChanges(groupId: string, previous: { items: ExpenseItemLocal[]; splits: ExpenseItemSplitLocal[] }): Change[] {
  return [
    ...previous.splits.filter((s) => !s.deleted).map((s) => ({ entity: 'expense_item_splits' as const, remove: { id: s.id, groupId } })),
    ...previous.items.filter((i) => !i.deleted).map((i) => ({ entity: 'expense_items' as const, remove: { id: i.id, groupId } })),
  ];
}

export function ItemizedSection({
  m,
  people,
  draft,
  onChange,
  error,
  onReceipt,
}: {
  m: GroupModel;
  people: MemberLocal[];
  draft: BillDraft;
  onChange: (d: BillDraft) => void;
  error: string | null;
  onReceipt: (r: ParsedReceipt, photo: File) => void;
}) {
  const idx = (id: string) => m.members.findIndex((x) => x.id === id);
  const setItem = (id: string, patch: Partial<ItemDraft>) => onChange({ ...draft, items: draft.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const addItem = () => onChange({ ...draft, items: [...draft.items, emptyItem(draft.items.at(-1)?.members ?? people.map((p) => p.id))] });
  const removeItem = (id: string) => {
    const items = draft.items.filter((i) => i.id !== id);
    onChange({ ...draft, items: items.length ? items : [emptyItem(people.map((p) => p.id))] });
  };
  const toggleIn = (list: string[], id: string, on: boolean) => (on ? [...list, id].sort((a, b) => idx(a) - idx(b)) : list.filter((x) => x !== id));

  return (
    <section className="panel flex flex-col gap-5 p-5 sm:p-6" aria-labelledby="items-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="items-title" className="text-xl">
          What was on the bill?
        </h2>
        <ReceiptScan onResult={onReceipt} />
      </div>

      <ol className="flex flex-col gap-4">
        {draft.items.map((it, n) => {
          const qty = Number(it.qty || '1');
          const unit = parseAmount(it.price);
          const line = unit !== null && qty > 0 ? Math.round(qty * unit) : null;
          const label = it.name.trim() || `Item ${n + 1}`;
          return (
            <li key={it.id} className="rounded-base border-2 border-border bg-background/50 p-3 sm:p-4">
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_7rem_auto]">
                <label className="col-span-3 flex min-w-0 flex-col gap-1 sm:col-span-1">
                  <span className="text-xs font-semibold text-muted">Item {n + 1}</span>
                  <Input value={it.name} onChange={(e) => setItem(it.id, { name: e.target.value })} placeholder={['Pizza', 'Beer', 'Dessert'][n % 3]} maxLength={80} aria-label={`Item ${n + 1} name`} />
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-xs font-semibold text-muted">Qty</span>
                  <Input value={it.qty} onChange={(e) => setItem(it.id, { qty: e.target.value })} inputMode="decimal" className="amount px-2 text-center" aria-label={`${label} quantity`} />
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-xs font-semibold text-muted">Price each</span>
                  <Input value={it.price} onChange={(e) => setItem(it.id, { price: e.target.value })} inputMode="decimal" placeholder="₹0" className="amount px-2 text-right" aria-label={`${label} price each`} />
                </label>
                <Button type="button" variant="ghost" size="icon" onClick={() => removeItem(it.id)} aria-label={`Remove ${label}`}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>

              <div className="phone-pairs mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={`Who had ${label}`}>
                {people.map((p) => (
                  <PersonToggle
                    key={p.id}
                    name={m.name(p.id)}
                    dotName={p.displayName}
                    index={idx(p.id)}
                    checked={it.members.includes(p.id)}
                    onChange={(on) => setItem(it.id, { members: toggleIn(it.members, p.id, on) })}
                  />
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setItem(it.id, { rule: it.rule === 'equal' ? 'shares' : 'equal', values: {} })}
                  className="tap inline-flex items-center gap-1.5 rounded-base px-1 font-semibold text-muted hover:text-foreground"
                  aria-expanded={it.rule !== 'equal'}
                >
                  <SlidersHorizontal className="size-4" aria-hidden="true" />
                  {it.rule === 'equal' ? `Split equally${it.members.length > 1 ? ` between ${it.members.length}` : ''}. Change` : 'Split equally instead'}
                </button>
                {line !== null && line > 0 && <span className="amount text-base">{formatMoney(line)}</span>}
              </div>

              {it.rule !== 'equal' && (
                <div className="mt-2 flex flex-col gap-2 border-t-2 border-dashed border-border pt-3">
                  <Segmented
                    label={`How to split ${label}`}
                    value={it.rule}
                    onChange={(rule) => setItem(it.id, { rule, values: {} })}
                    options={[
                      { value: 'shares', label: 'Shares' },
                      { value: 'exact', label: 'Exact ₹' },
                    ]}
                  />
                  {it.members.map((id) => (
                    <label key={id} className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate font-semibold">{m.name(id)}</span>
                      <Input
                        value={it.values[id] ?? ''}
                        onChange={(e) => setItem(it.id, { values: { ...it.values, [id]: e.target.value } })}
                        inputMode="decimal"
                        placeholder={it.rule === 'shares' ? '1' : '₹0'}
                        className="amount w-28 text-right"
                        aria-label={`${m.name(id)}: ${it.rule === 'shares' ? 'shares' : 'amount'} of ${label}`}
                      />
                    </label>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="neutral" onClick={addItem} className="self-start max-sm:w-full">
        <Plus aria-hidden="true" /> Add item
      </Button>

      <fieldset className="flex flex-col gap-3 border-t-2 border-dashed border-border pt-5">
        <legend className="sr-only">Tax, tip and discount</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ['charges', 'Tax & charges', 'GST, service'],
              ['tip', 'Tip', 'For the staff'],
              ['discount', 'Discount', 'Taken off'],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className="grid min-w-0 grid-cols-[minmax(0,1fr)_8rem] items-center gap-x-3 gap-y-1 sm:grid-cols-1 sm:items-start">
              <span className="flex min-w-0 flex-col">
                <span className="font-heading font-bold">{label}</span>
                <span className="text-xs text-muted">{hint}</span>
              </span>
              <Input value={draft[k]} onChange={(e) => onChange({ ...draft, [k]: e.target.value })} inputMode="decimal" placeholder="₹0" className="amount text-right" />
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">Split equally among everyone on the bill.</p>
      </fieldset>

      {draft.showRest ? (
        <div className="flex flex-col gap-3 rounded-base border-2 border-dashed border-border p-3 sm:p-4">
          <div className="flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-heading font-bold">Split the rest equally</span>
              <span className="text-xs text-muted">Anything you didn’t list item by item.</span>
              <Input value={draft.rest} onChange={(e) => onChange({ ...draft, rest: e.target.value })} inputMode="decimal" placeholder="₹0" className="amount mt-1 text-right" />
            </label>
            <Button type="button" variant="ghost" size="icon" onClick={() => onChange({ ...draft, showRest: false, rest: '' })} aria-label="Remove the rest of the bill">
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
          <div className="phone-pairs flex flex-wrap gap-2" role="group" aria-label="Who shares the rest">
            {people.map((p) => (
              <PersonToggle
                key={p.id}
                name={m.name(p.id)}
                dotName={p.displayName}
                index={idx(p.id)}
                checked={draft.restMembers.includes(p.id)}
                onChange={(on) => onChange({ ...draft, restMembers: toggleIn(draft.restMembers, p.id, on) })}
              />
            ))}
          </div>
        </div>
      ) : (
        <Button type="button" variant="ghost" className="self-start" onClick={() => onChange({ ...draft, showRest: true })}>
          <Plus aria-hidden="true" /> Split the rest of the bill equally
        </Button>
      )}

      {error && (
        <p role="alert" className={cn('text-sm font-semibold text-[#B42318]')}>
          {error}
        </p>
      )}
    </section>
  );
}
