import { buildTimeline, resolveDay, tripLength } from '@ttmm/domain';
import { HandCoins, Plus, Receipt } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Amount, BalanceChip } from '@/components/Money';
import { EmptyState, PendingMark } from '@/components/kit';
import { buttonVariants } from '@/components/ui/button';
import type { ExpenseLocal, SettlementLocal } from '@/data/db';
import { myPart, payersOf, titleOf, usePendingIds, type GroupModel } from '@/data/group';
import { formatDate, monthLabel } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { CategoryTile, PersonDot } from '@/components/kit';
import { useGroupModel } from './GroupLayout';

type Entry = { kind: 'expense'; e: ExpenseLocal; date: string; at: string } | { kind: 'payment'; s: SettlementLocal; date: string; at: string };

interface Section {
  key: string;
  title: string;
  subtitle?: string;
  totalMinor: number;
  entries: Entry[];
}

function sectionsFor(m: GroupModel, onlyMine: boolean, day: number | 'all'): Section[] {
  const me = m.me?.id;
  const mine = (e: ExpenseLocal) => !onlyMine || (!!me && (e.participantMemberIds.includes(me) || (e.paidBy[me] ?? 0) > 0));
  const expenses = m.expenses.filter(mine);
  const payments = m.settlements.filter((s) => !onlyMine || s.fromMemberId === me || s.toMemberId === me);

  if (m.group.type === 'trip' && m.group.startDate) {
    const start = m.group.startDate;
    const timeline = buildTimeline(
      expenses.map((e) => ({ ...e, paidByMemberIds: payersOf(e) })),
      start,
      day === 'all' ? {} : { day },
    );
    const out: Section[] = timeline.map((s) => ({
      key: `d${s.day}`,
      title: s.day ? `Day ${s.day}` : 'Before the trip',
      subtitle: s.date ? formatDate(s.date) : undefined,
      totalMinor: s.totalMinor,
      entries: s.expenses.map((e) => ({ kind: 'expense' as const, e: e as ExpenseLocal, date: e.date, at: (e as ExpenseLocal).createdAt ?? '' })),
    }));
    if (day === 'all' && payments.length) {
      out.push({
        key: 'payments',
        title: 'Payments',
        totalMinor: payments.reduce((a, s) => a + s.amountMinor, 0),
        entries: payments.map((s) => ({ kind: 'payment', s, date: s.date, at: s.createdAt ?? '' })),
      });
    }
    return out;
  }

  // Everyday groups: newest first, by month.
  const entries: Entry[] = [
    ...expenses.map((e) => ({ kind: 'expense' as const, e, date: e.date, at: e.createdAt ?? '' })),
    ...payments.map((s) => ({ kind: 'payment' as const, s, date: s.date, at: s.createdAt ?? '' })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  const months = new Map<string, Section>();
  for (const en of entries) {
    const k = en.date.slice(0, 7);
    let s = months.get(k);
    if (!s) months.set(k, (s = { key: k, title: monthLabel(en.date), totalMinor: 0, entries: [] }));
    s.entries.push(en);
    if (en.kind === 'expense') s.totalMinor += en.e.amountMinor;
  }
  return [...months.values()];
}

export function GroupExpenses() {
  const m = useGroupModel();
  const pending = usePendingIds();
  const [onlyMine, setOnlyMine] = useState(false);
  const [day, setDay] = useState<number | 'all'>('all');
  const sections = useMemo(() => sectionsFor(m, onlyMine, day), [m, onlyMine, day]);

  const isTrip = m.group.type === 'trip' && !!m.group.startDate;
  const days = useMemo(() => {
    if (!isTrip) return [];
    const len = tripLength(m.group.startDate!, m.group.endDate) ?? 0;
    const used = m.expenses.map((e) => resolveDay({ ...e, paidByMemberIds: [] }, m.group.startDate)).filter((d): d is number => !!d);
    return [...new Set([...Array.from({ length: len }, (_, i) => i + 1), ...used])].sort((a, b) => a - b);
  }, [isTrip, m]);

  if (m.expenses.length === 0 && m.settlements.length === 0) {
    return (
      <EmptyState
        icon={<Receipt className="size-8" strokeWidth={2.5} aria-hidden="true" />}
        title="No expenses yet"
        action={
          <Link to="expenses/new" className={buttonVariants({ size: 'lg' })}>
            <Plus aria-hidden="true" /> Add the first expense
          </Link>
        }
      >
        {isTrip ? 'Add what was spent, day by day. Only the people who were there share each one.' : 'Add a bill and pick who shares it.'}
      </EmptyState>
    );
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {days.length > 1 && (
          <div role="radiogroup" aria-label="Show day" className="-mx-1 flex max-w-full gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {(['all', ...days] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={day === d}
                onClick={() => setDay(d)}
                className={cn(
                  'min-h-10 shrink-0 rounded-full border-2 border-border px-3.5 text-sm font-bold whitespace-nowrap',
                  day === d ? 'bg-main shadow-sm' : 'bg-secondary-background',
                )}
              >
                {d === 'all' ? 'All days' : `Day ${d}`}
              </button>
            ))}
          </div>
        )}
        {m.me && (
          <button
            type="button"
            role="switch"
            aria-checked={onlyMine}
            onClick={() => setOnlyMine(!onlyMine)}
            className={cn('min-h-10 shrink-0 rounded-full border-2 border-border px-3.5 text-sm font-bold', onlyMine ? 'bg-accent shadow-sm' : 'bg-secondary-background')}
          >
            {onlyMine ? '✓ ' : ''}Only mine
          </button>
        )}
      </div>

      {sections.length === 0 && <p className="panel p-6 text-center text-muted">Nothing here with these filters.</p>}

      {sections.map((s) => (
        <section key={s.key} aria-labelledby={`sec-${s.key}`} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h2 id={`sec-${s.key}`} className="text-xl">
              {s.title}
              {s.subtitle && <span className="ml-2 font-sans text-base font-semibold text-muted">{s.subtitle}</span>}
            </h2>
            {s.totalMinor > 0 && <Amount minor={s.totalMinor} className="text-lg text-muted" />}
          </div>
          <ul className="panel flex flex-col divide-y-2 divide-dashed divide-border overflow-hidden">
            {s.entries.map((en) =>
              en.kind === 'expense' ? (
                <ExpenseRow key={en.e.id} m={m} e={en.e} pending={pending.has(en.e.id)} showDate={!isTrip} />
              ) : (
                <PaymentRow key={en.s.id} m={m} s={en.s} pending={pending.has(en.s.id)} />
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
    <BalancesAside m={m} />
    </div>
  );
}

const label = (n: number, me: boolean) => (n > 0 ? (me ? 'get' : 'gets') : n < 0 ? (me ? 'owe' : 'owes') : 'settled');

/** Wide screens: everyone's balance beside the list, so you needn't switch tabs to see it. */
function BalancesAside({ m }: { m: GroupModel }) {
  const people = m.members.filter((x) => x.status !== 'left' || (m.net.get(x.id) ?? 0) !== 0).sort((a, b) => (m.net.get(b.id) ?? 0) - (m.net.get(a.id) ?? 0));
  return (
    <aside className="panel sticky top-8 hidden flex-col p-5 xl:flex" aria-labelledby="aside-bal">
      <h2 id="aside-bal" className="text-lg">
        Balances
      </h2>
      <ul className="mt-2 flex flex-col divide-y-2 divide-dashed divide-border">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 py-2.5">
            <PersonDot name={p.displayName} index={m.members.indexOf(p)} size="sm" />
            <span className="min-w-0 flex-1 truncate font-semibold">{p.id === m.me?.id ? 'You' : p.displayName}</span>
            <BalanceChip netMinor={m.net.get(p.id) ?? 0} size="sm" labelOverride={label(m.net.get(p.id) ?? 0, p.id === m.me?.id)} />
          </li>
        ))}
      </ul>
      <Link to="balances" className={cn(buttonVariants({ variant: 'neutral' }), 'mt-3')}>
        <HandCoins aria-hidden="true" /> Settle up
      </Link>
    </aside>
  );
}


function ExpenseRow({ m, e, pending, showDate }: { m: GroupModel; e: ExpenseLocal; pending: boolean; showDate: boolean }) {
  const part = myPart(m, e);
  const payers = payersOf(e);
  const paidBy = payers.length === 1 ? m.name(payers[0]!) : `${payers.length} people`;
  return (
    <li>
      <Link to={`expenses/${e.id}`} className="flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-background sm:px-4">
        <CategoryTile category={e.category} description={e.description} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-heading text-lg leading-snug font-bold break-words">{titleOf(e, m.group).replace(/^Day \d+ · /, '')}</span>
          <span className="block text-sm text-muted">
            {showDate && <>{formatDate(e.date, { weekday: false })} · </>}
            {paidBy} paid <Amount minor={e.amountMinor} /> · {e.participantMemberIds.length} {e.participantMemberIds.length === 1 ? 'person' : 'people'}
          </span>
          {pending && <PendingMark />}
        </span>
        <span className="flex shrink-0 flex-col items-end text-right">
          {part.kind === 'none' ? (
            <span className="text-sm text-muted">{m.me && !e.participantMemberIds.includes(m.me.id) ? 'not involved' : 'no balance'}</span>
          ) : (
            <>
              <span className="text-xs font-semibold">{part.kind === 'lent' ? 'you lent' : 'you borrowed'}</span>
              <span className={cn('rounded-base border-2 border-border px-1.5', part.kind === 'lent' ? 'bg-owed' : 'bg-owe')}>
                <Amount minor={part.amountMinor} />
              </span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

function PaymentRow({ m, s, pending }: { m: GroupModel; s: SettlementLocal; pending: boolean }) {
  return (
    <li className="flex items-center gap-3 bg-[repeating-linear-gradient(135deg,transparent_0_10px,#F4F1FF_10px_20px)] px-3 py-3.5 sm:px-4">
      <span className="grid w-11 shrink-0 place-items-center">
        <HandCoins className="size-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {m.name(s.fromMemberId)} paid {m.name(s.toMemberId) === 'You' ? 'you' : m.name(s.toMemberId)}
        </span>
        <span className="text-sm text-muted">
          {formatDate(s.date)} · {s.method === 'upi' ? 'UPI' : s.method === 'cash' ? 'Cash' : 'Other'}
          {s.note && ` · ${s.note}`}
        </span>
        {pending && <PendingMark />}
      </span>
      <Amount minor={s.amountMinor} className="shrink-0 text-lg" />
    </li>
  );
}

