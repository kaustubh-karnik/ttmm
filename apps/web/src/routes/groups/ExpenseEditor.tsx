import { computeExpenseShares, dateOfDay, DomainError, formatMoney, parseAmount, resolveDay, schemas, toDecimalString, tripLength, type SplitType } from '@ttmm/domain';
import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { EmptyState, Field, PageHeader, PersonDot, PersonToggle, Segmented } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { db, type ExpenseItemLocal, type ExpenseItemSplitLocal, type ExpenseLocal } from '@/data/db';
import { useLiveQuery } from '@/data/hooks';
import { CategoryPicker } from '@/components/CategoryPicker';
import { guessCategory } from '@/lib/categories';
import { PhotoPicker, toNewPhoto, type NewPhoto } from '@/components/BillPhotos';
import { activeMembers, logActivity, titleOf, type GroupModel } from '@/data/group';
import { addPhotos, preparePhoto, removePhoto, useExpensePhotos } from '@/data/photos';
import { newId, write, type Change } from '@/data/repo';
import { formatDate, todayIso } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useGroupModel } from './GroupLayout';
import { billChanges, clearBillChanges, draftFromReceipt, draftFromRows, emptyBill, evaluateBill, ItemizedSection, type BillDraft } from './ItemizedSection';

type Previous = { items: ExpenseItemLocal[]; splits: ExpenseItemSplitLocal[] };

const SPLITS: { value: SplitType; label: string; hint: string }[] = [
  { value: 'equal', label: 'Equally', hint: 'Everyone ticked pays the same.' },
  { value: 'exact', label: 'Exact amounts', hint: 'Type what each person owes. It has to add up to the total.' },
  { value: 'percent', label: 'Percent', hint: 'Give each person a percentage. It has to add up to 100%.' },
  { value: 'shares', label: 'Shares', hint: 'Whole-number shares. A couple might count as 2.' },
  { value: 'adjustment', label: 'Adjust', hint: 'Split equally, then add or take off for some people (like +₹200 for an extra drink).' },
];

/** "-120.5" → -12050 paise; "" → 0. */
function signedAmount(v: string): number | null {
  const t = v.trim();
  if (!t) return 0;
  const neg = t.startsWith('-');
  const n = parseAmount(neg ? t.slice(1) : t.replace(/^\+/, ''));
  return n === null ? null : neg ? -n : n;
}

function initialValues(e: ExpenseLocal | undefined): Record<string, string> {
  if (!e?.splitType || e.splitType === 'equal') return {};
  return Object.fromEntries(
    Object.entries(e.splitValues).map(([k, v]) => [k, e.splitType === 'exact' || e.splitType === 'adjustment' ? toDecimalString(v) : String(v)]),
  );
}

export function ExpenseEditorPage() {
  const m = useGroupModel();
  const { expenseId } = useParams();
  const existing = expenseId ? m.expenses.find((e) => e.id === expenseId) : undefined;
  const previous = useLiveQuery<Previous>(
    async () =>
      existing
        ? { items: await db.expense_items.where('expenseId').equals(existing.id).toArray(), splits: await db.expense_item_splits.where('expenseId').equals(existing.id).toArray() }
        : { items: [], splits: [] },
    [existing?.id],
  );

  if (expenseId && !existing) {
    return <EmptyState icon="🔍" title="Expense not found">It may have been deleted.</EmptyState>;
  }
  if (!m.me) {
    return <EmptyState icon="🙈" title="You’re not in this group">Only members can add expenses.</EmptyState>;
  }
  if (!previous) return null;
  return <ExpenseEditor key={existing?.id ?? 'new'} m={m} existing={existing} previous={previous} />;
}

function ExpenseEditor({ m, existing, previous }: { m: GroupModel; existing?: ExpenseLocal; previous: Previous }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const people = activeMembers(m);
  // Someone who has left but is in this expense still shows, so editing doesn't drop them.
  const shown = m.members.filter((p) => p.status !== 'left' || existing?.participantMemberIds.includes(p.id) || (existing?.paidBy[p.id] ?? 0) > 0);
  const idx = (id: string) => m.members.findIndex((x) => x.id === id);
  const last = m.sorted[0];
  const trip = m.group.type === 'trip' && m.group.startDate ? m.group.startDate : null;

  // An item-by-item bill's total follows its items (it was checked when saved).
  const [amount, setAmount] = useState(existing && existing.mode !== 'itemized' ? toDecimalString(existing.amountMinor) : '');
  const [description, setDescription] = useState(existing?.description ?? '');
  // null: follow the guess from the description, until you pick one yourself.
  const [pickedCategory, setPickedCategory] = useState<string | null>(existing && existing.category !== 'general' ? existing.category : null);
  const category = pickedCategory ?? guessCategory(description);
  const [date, setDate] = useState(() => {
    if (existing) return existing.date;
    const today = todayIso();
    // During a trip default to today; otherwise the trip's last used day.
    if (trip && last && (today < trip || (m.group.endDate && today > m.group.endDate))) return last.date;
    return today;
  });
  const payerIds = existing ? Object.keys(existing.paidBy).filter((k) => existing.paidBy[k]! > 0) : [m.me!.id];
  const [multiPay, setMultiPay] = useState(payerIds.length > 1);
  const [payer, setPayer] = useState(payerIds[0] ?? m.me!.id);
  const [paidAmounts, setPaidAmounts] = useState<Record<string, string>>(() =>
    existing && payerIds.length > 1 ? Object.fromEntries(payerIds.map((k) => [k, toDecimalString(existing.paidBy[k]!)])) : {},
  );
  const [participants, setParticipants] = useState<string[]>(existing?.participantMemberIds ?? people.map((p) => p.id));
  const [splitType, setSplitType] = useState<SplitType>(existing?.splitType ?? 'equal');
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(existing));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const savedPhotos = useExpensePhotos(existing?.id);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const keptPhotos = savedPhotos.filter((p) => !removedPhotoIds.includes(p.id));
  const everyone = people.map((p) => p.id);
  const [mode, setMode] = useState<'simple' | 'itemized'>(existing?.mode ?? 'simple');
  const [bill, setBill] = useState<BillDraft>(() =>
    existing?.mode === 'itemized' ? draftFromRows(existing, previous.items, previous.splits, everyone) : emptyBill(everyone),
  );
  const billCheck = useMemo(() => (mode === 'itemized' ? evaluateBill(bill) : null), [mode, bill]);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  const typedTotal = parseAmount(amount);
  // Item by item, the total can come from the items; typing the bill's total double-checks it.
  const totalMinor = mode === 'itemized' && !amount.trim() ? (billCheck?.result?.totalMinor ?? null) : typedTotal;
  const day = trip ? resolveDay({ id: '', description: '', date, amountMinor: 0, participantMemberIds: [], paidByMemberIds: [] }, trip) : null;
  const days = trip ? Math.max(tripLength(trip, m.group.endDate) ?? 0, day ?? 0, 1) : 0;

  const toggle = (id: string, on: boolean) => setParticipants(on ? [...participants, id].sort((a, b) => idx(a) - idx(b)) : participants.filter((x) => x !== id));

  // Build the row and check it with the same code the server uses.
  const check = useMemo(() => {
    const errors: Record<string, string> = {};
    const itemized = mode === 'itemized' && billCheck;
    if (itemized) {
      if (amount.trim() && (typedTotal === null || typedTotal <= 0)) errors.amount = 'Check the bill total';
      if (billCheck.error) errors.items = billCheck.error;
      else if (billCheck.result && typedTotal && billCheck.result.totalMinor !== typedTotal) {
        const diff = billCheck.result.totalMinor - typedTotal;
        errors.items = `Items, tax and tip add up to ${formatMoney(billCheck.result.totalMinor)}, but the bill says ${formatMoney(typedTotal)}: ${diff > 0 ? 'over' : 'short'} by ${formatMoney(Math.abs(diff))}`;
      } else if (billCheck.result && billCheck.result.totalMinor <= 0) errors.items = 'The bill comes to ₹0';
    } else if (totalMinor === null || totalMinor <= 0) errors.amount = 'Enter the amount';
    const who = itemized ? (billCheck.result?.participants ?? []) : participants;
    if (!description.trim()) errors.description = 'Say what it was for';
    if (!itemized && participants.length === 0) errors.participants = 'Pick at least one person';

    const paidBy: Record<string, number> = {};
    if (multiPay) {
      let sum = 0;
      for (const [k, v] of Object.entries(paidAmounts)) {
        const n = parseAmount(v || '0');
        if (n === null) errors.paidBy = 'Check the amounts each person paid';
        else if (n > 0) {
          paidBy[k] = n;
          sum += n;
        }
      }
      if (!errors.paidBy && totalMinor) {
        if (sum === 0) errors.paidBy = 'Enter how much each person paid';
        else if (sum !== totalMinor) errors.paidBy = `Paid amounts add up to ${formatMoney(sum)}, ${sum > totalMinor ? 'over' : 'short'} by ${formatMoney(Math.abs(totalMinor - sum))}`;
      }
    } else if (totalMinor) paidBy[payer] = totalMinor;

    const splitValues: Record<string, number> = {};
    if (!itemized && splitType !== 'equal') {
      for (const id of participants) {
        const raw = values[id] ?? '';
        const n =
          splitType === 'exact'
            ? parseAmount(raw || '0')
            : splitType === 'adjustment'
              ? signedAmount(raw)
              : splitType === 'shares'
                ? raw === ''
                  ? 1
                  : /^\d+$/.test(raw.trim())
                    ? Number(raw)
                    : null
                : raw === ''
                  ? 0
                  : Number(raw);
        if (n === null || Number.isNaN(n)) errors.split = 'Check the numbers in the split';
        else splitValues[id] = n;
      }
      if (!errors.split && totalMinor) {
        const sum = Object.values(splitValues).reduce((a, b) => a + b, 0);
        if (splitType === 'exact' && sum !== totalMinor)
          errors.split = `These add up to ${formatMoney(sum)}: ${sum > totalMinor ? 'over' : 'short'} by ${formatMoney(Math.abs(totalMinor - sum))}`;
        if (splitType === 'percent' && Math.abs(sum - 100) > 0.001) errors.split = `These add up to ${Math.round(sum * 100) / 100}%, not 100%`;
      }
    }

    const row = {
      id: existing?.id ?? '',
      groupId: m.group.id,
      description: description.trim(),
      date,
      dayNumber: null,
      amountMinor: totalMinor ?? 0,
      currency: m.group.currency,
      category,
      mode: itemized ? ('itemized' as const) : ('simple' as const),
      splitType: itemized ? null : splitType,
      splitValues: itemized ? {} : splitValues,
      participantMemberIds: who,
      ...(itemized ? billCheck.extras : { chargesMinor: 0, tipMinor: 0, discountMinor: 0, restMinor: 0, restMemberIds: [] }),
      paidBy,
      notes: notes.trim(),
      createdBy: existing?.createdBy ?? user!.id,
    };

    let owed = new Map<string, number>();
    if (itemized) {
      // The preview shows as soon as the bill adds up (a missing description doesn't matter for it).
      if (!errors.items && !errors.amount && !errors.paidBy && billCheck.result) owed = billCheck.result.owed;
    } else if (!errors.amount && !errors.participants && !errors.paidBy && !errors.split) {
      try {
        const shares = computeExpenseShares({ ...schemas.expenseRow.parse({ ...row, id: existing?.id ?? newId(), description: row.description || 'x' }) });
        owed = new Map(shares.map((s) => [s.memberId, s.owedMinor]));
      } catch (e) {
        errors.split = e instanceof DomainError ? e.message : 'This split doesn’t add up';
      }
    }
    return { errors, row, owed, who };
  }, [category, mode, billCheck, amount, typedTotal, totalMinor, description, participants, multiPay, paidAmounts, payer, splitType, values, date, notes, existing, m.group, user]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (Object.keys(check.errors).length || !user) return;
    setBusy(true);
    const id = existing?.id ?? newId();
    const row = { ...check.row, id };
    const changes: Change[] = [{ entity: 'expenses', row }];
    if (mode === 'itemized') changes.push(...billChanges(bill, row, previous));
    else if (previous.items.length) changes.push(...clearBillChanges(m.group.id, previous));
    await write(changes);
    for (const p of savedPhotos) if (removedPhotoIds.includes(p.id)) await removePhoto(p);
    await addPhotos({ id, groupId: m.group.id }, newPhotos.map((n) => n.photo), user.id);
    const title = titleOf({ ...(existing ?? ({} as ExpenseLocal)), ...row, version: 0, deleted: false } as ExpenseLocal, m.group);
    await logActivity(m.group.id, user.id, existing ? 'expense_edited' : 'expense_added', `${existing ? 'Edited' : 'Added'} “${title}” (${formatMoney(row.amountMinor)})`, id);
    navigate(existing ? `/groups/${m.group.id}/expenses/${id}` : `/groups/${m.group.id}`, { replace: true });
  };

  // Split and payer totals are guidance while you type, so they show straight away.
  const typed = (o: Record<string, string>) => Object.values(o).some((v) => v.trim() !== '');
  const live = { split: typed(values), paidBy: typed(paidAmounts), items: bill.items.some((i) => i.name.trim() && i.price.trim()) } as Record<string, boolean>;
  const err = (k: string) => (showErrors || live[k] ? (check.errors[k] ?? null) : null);
  const splitHint = SPLITS.find((s) => s.value === splitType)!.hint;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={existing ? 'Edit expense' : 'Add expense'} />
      <form onSubmit={submit} noValidate className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          <section className="panel flex flex-col gap-6 p-5 sm:p-6" aria-label="The basics">
            <Segmented
              label="How to enter it"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'simple', label: 'Split the total' },
                { value: 'itemized', label: 'Item by item' },
              ]}
            />
            <Field
              label={mode === 'itemized' ? 'Bill total (optional)' : 'Amount'}
              htmlFor="x-amount"
              error={err('amount')}
              hint={mode === 'itemized' ? 'Leave it blank to use the items’ total, or type the bill’s total to check nothing’s missing.' : undefined}
            >
              <div className="relative">
                <span className="amount pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-3xl" aria-hidden="true">
                  ₹
                </span>
                <Input
                  id="x-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus={!existing}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  aria-invalid={!!err('amount')}
                  className="amount h-16 pl-11 text-3xl"
                />
              </div>
            </Field>
            <Field label="What was it for?" htmlFor="x-desc" error={err('description')}>
              <Input
                id="x-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={m.group.type === 'trip' ? 'Hotel lunch' : 'Groceries'}
                maxLength={120}
                autoComplete="off"
                aria-invalid={!!err('description')}
              />
            </Field>
            <CategoryPicker value={category} guessed={pickedCategory === null} onChange={setPickedCategory} />
            {trip ? (
              <Field label="Which day?" hint={`${day ? `Day ${day} · ` : ''}${formatDate(date)}`}>
                <div role="radiogroup" aria-label="Trip day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
                  {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={day === d}
                      onClick={() => setDate(dateOfDay(d, trip))}
                      className={cn(
                        'flex min-h-12 min-w-16 shrink-0 flex-col items-center justify-center rounded-base border-2 border-border px-2 leading-tight',
                        day === d ? 'bg-main shadow-sm' : 'bg-secondary-background',
                      )}
                    >
                      <span className="font-heading font-bold">Day {d}</span>
                      <span className="text-xs text-muted">{formatDate(dateOfDay(d, trip), { weekday: false })}</span>
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <span className="shrink-0 text-muted">Or pick a date:</span>
                  <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-10 flex-1 text-sm sm:w-auto sm:flex-none" />
                </label>
              </Field>
            ) : (
              <Field label="Date" htmlFor="x-date">
                <Input id="x-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="sm:w-auto" />
              </Field>
            )}
          </section>

          <section className="panel flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="paid-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="paid-title" className="text-xl">
                Who paid?
              </h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setMultiPay(!multiPay)}>
                {multiPay ? 'One person paid' : 'More than one person paid'}
              </Button>
            </div>
            {!multiPay ? (
              <div role="radiogroup" aria-labelledby="paid-title" className="phone-pairs flex flex-wrap gap-2">
                {shown.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={payer === p.id}
                    onClick={() => setPayer(p.id)}
                    className={cn(
                      'inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-full border-2 border-border py-1 pr-3.5 pl-1 font-semibold',
                      payer === p.id ? 'bg-main shadow-sm' : 'bg-secondary-background',
                    )}
                  >
                    <PersonDot name={p.displayName} index={idx(p.id)} size="sm" />
                    <span className="min-w-0 truncate">{m.name(p.id)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {shown.map((p) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <PersonDot name={p.displayName} index={idx(p.id)} size="sm" />
                    <label htmlFor={`pay-${p.id}`} className="min-w-0 flex-1 truncate font-semibold">
                      {m.name(p.id)}
                    </label>
                    <Input
                      id={`pay-${p.id}`}
                      inputMode="decimal"
                      placeholder="0"
                      value={paidAmounts[p.id] ?? ''}
                      onChange={(e) => setPaidAmounts({ ...paidAmounts, [p.id]: e.target.value })}
                      className="amount w-32 text-right"
                    />
                  </li>
                ))}
              </ul>
            )}
            {err('paidBy') && (
              <p role="alert" className="text-sm font-semibold text-[#B42318]">
                {err('paidBy')}
              </p>
            )}
          </section>

          {mode === 'itemized' ? (
            <ItemizedSection
              m={m}
              people={shown}
              draft={bill}
              onChange={setBill}
              error={err('items')}
              onReceipt={(r, file) => {
                // The scanned receipt becomes a bill photo too; remove it below if you don't want to keep it.
                if (keptPhotos.length + newPhotos.length < schemas.PHOTO_LIMITS.perExpense) {
                  void preparePhoto(file).then((p) => setNewPhotos((cur) => [...cur, toNewPhoto(p)]), () => undefined);
                }
                setBill(draftFromReceipt(bill, r, everyone));
                if (r.totalMinor && !amount.trim()) setAmount(toDecimalString(r.totalMinor));
              }}
            />
          ) : (
          <section className="panel flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="split-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="split-title" className="text-xl">
                Who shares it?
              </h2>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setParticipants(people.map((p) => p.id))}>
                  Everyone
                </Button>
                {last && !existing && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setParticipants(last.participantMemberIds.filter((id) => m.memberById.has(id)))}>
                    Same as last
                  </Button>
                )}
              </div>
            </div>
            <div className="phone-pairs flex flex-wrap gap-2" role="group" aria-labelledby="split-title">
              {shown.map((p) => (
                <PersonToggle key={p.id} name={m.name(p.id)} dotName={p.displayName} index={idx(p.id)} checked={participants.includes(p.id)} onChange={(on) => toggle(p.id, on)} />
              ))}
            </div>
            {err('participants') && (
              <p role="alert" className="text-sm font-semibold text-[#B42318]">
                {err('participants')}
              </p>
            )}

            <div className="mt-2 flex flex-col gap-2">
              <span className="font-heading font-bold" id="how-title">
                How?
              </span>
              <Segmented label="How to split" value={splitType} options={SPLITS} onChange={setSplitType} />
              <p className="text-sm text-muted">{splitHint}</p>
            </div>

            {splitType !== 'equal' && participants.length > 0 && (
              <ul className="flex flex-col gap-2">
                {participants.map((id) => (
                  <li key={id} className="flex items-center gap-3">
                    <PersonDot name={m.memberById.get(id)?.displayName ?? '?'} index={idx(id)} size="sm" />
                    <label htmlFor={`sv-${id}`} className="min-w-0 flex-1 truncate font-semibold">
                      {m.name(id)}
                    </label>
                    <div className="relative">
                      {(splitType === 'exact' || splitType === 'adjustment') && (
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true">
                          ₹
                        </span>
                      )}
                      <Input
                        id={`sv-${id}`}
                        inputMode={splitType === 'adjustment' ? 'text' : 'decimal'}
                        placeholder={splitType === 'shares' ? '1' : splitType === 'adjustment' ? '+0' : '0'}
                        value={values[id] ?? ''}
                        onChange={(e) => setValues({ ...values, [id]: e.target.value })}
                        className={cn('amount w-32 text-right', (splitType === 'exact' || splitType === 'adjustment') && 'pl-7')}
                      />
                      {splitType === 'percent' && (
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" aria-hidden="true">
                          %
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {err('split') && (
              <p role="alert" className="text-sm font-semibold text-[#B42318]">
                {err('split')}
              </p>
            )}
          </section>
          )}

          <section className="panel p-5 sm:p-6">
            <Field label="Notes (optional)" htmlFor="x-notes">
              <Textarea id="x-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Bill number, who forgot their wallet…" />
            </Field>
            <div className="perforation my-5" />
            <PhotoPicker
              saved={keptPhotos}
              added={newPhotos}
              onAdd={(ps) => setNewPhotos((cur) => [...cur, ...ps])}
              onRemoveSaved={(p) => setRemovedPhotoIds((cur) => [...cur, p.id])}
              onRemoveAdded={(key) => setNewPhotos((cur) => cur.filter((n) => n.key !== key))}
            />
          </section>
        </div>

        <aside className="panel sticky top-6 flex flex-col lg:top-8" aria-labelledby="preview-title">
          <div className="p-5">
            <h2 id="preview-title" className="text-lg">
              {description.trim() || 'New expense'}
            </h2>
            <Amount minor={totalMinor ?? 0} className="text-4xl" />
          </div>
          <div className="perforation mx-5" />
          <ul className="flex flex-col gap-2 p-5" aria-label="Each person’s share">
            {check.who.length === 0 && <li className="text-muted">{mode === 'itemized' ? 'Add items and pick who had them' : 'No one picked yet'}</li>}
            {check.who.map((id) => {
              const lines = mode === 'itemized' ? billCheck?.result?.breakdown.get(id) : undefined;
              return (
                <li key={id} className="flex flex-col">
                  <span className="flex items-center gap-2">
                    <PersonDot name={m.memberById.get(id)?.displayName ?? '?'} index={idx(id)} size="sm" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{m.name(id)}</span>
                    {check.owed.has(id) ? <Amount minor={check.owed.get(id)!} /> : <span className="text-muted">–</span>}
                  </span>
                  {lines && lines.length > 0 && (
                    <span className="mt-0.5 ml-9 text-xs leading-relaxed text-muted">
                      {lines.map((l, i) => (
                        <span key={i}>
                          {i > 0 && (l.amountMinor < 0 ? ' − ' : ' + ')}
                          {l.label} {formatMoney(Math.abs(l.amountMinor))}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-2 p-5 pt-0">
            <Button type="submit" size="lg" disabled={busy}>
              {existing ? 'Save changes' : 'Add expense'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          </div>
        </aside>
      </form>
    </div>
  );
}
