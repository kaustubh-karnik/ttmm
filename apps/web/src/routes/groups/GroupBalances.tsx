import { formatMoney, groupSummaryText, parseAmount, toDecimalString, type Debt } from '@ttmm/domain';
import { ArrowRight, Check, Copy, HandCoins, IndianRupee, MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { Field, PersonDot, Segmented } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { activeMembers, recordPayment, type GroupModel } from '@/data/group';
import { formatDate, todayIso } from '@/lib/dates';
import { copyText, openWhatsApp, shareContext } from '@/lib/share';
import { cn } from '@/lib/utils';
import { PaySheet, remindOnWhatsApp } from './PaySheet';
import { useGroupModel } from './GroupLayout';

interface PaymentDraft {
  from: string;
  to: string;
  amountMinor: number;
}

export function GroupBalances() {
  const m = useGroupModel();
  const { user } = useAuth();
  const [draft, setDraft] = useState<PaymentDraft | null>(null);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [copied, setCopied] = useState(false);
  const summary = () => groupSummaryText(shareContext(m), m.debts, m.totalSpentMinor);
  const owedToMe = m.debts.some((d) => d.to === m.me?.id);
  const needMyUpi = owedToMe && !user?.upiId;
  const people = m.members.filter((x) => x.status !== 'left' || (m.net.get(x.id) ?? 0) !== 0);
  const sortedPeople = [...people].sort((a, b) => (m.net.get(b.id) ?? 0) - (m.net.get(a.id) ?? 0));

  const mine = m.debts.filter((d) => d.from === m.me?.id || d.to === m.me?.id);
  const others = m.debts.filter((d) => d.from !== m.me?.id && d.to !== m.me?.id);
  const debtRow = (d: Debt) => (
    <DebtRow
      key={`${d.from}-${d.to}`}
      m={m}
      d={d}
      onPay={() => setPaying(d)}
      onRemind={() => remindOnWhatsApp(m, d)}
      onRecord={() => setDraft({ ...d })}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {m.me && <YourStanding m={m} />}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="panel p-5 sm:p-6" aria-labelledby="settle-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="settle-title" className="text-xl">
              Who pays whom
            </h2>
            <span className="text-sm text-muted">{m.group.simplifyDebts ? 'Fewest payments' : 'Per expense'}</span>
          </div>
          {m.debts.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 font-semibold">
              <span className="grid size-8 place-items-center rounded-full border-2 border-border bg-owed">
                <Check className="size-4" strokeWidth={3} aria-hidden="true" />
              </span>
              Everyone’s settled up.
            </p>
          ) : (
            <>
              {mine.length > 0 && <ul className="mt-4 flex flex-col gap-3">{mine.map(debtRow)}</ul>}
              {others.length > 0 && (
                <>
                  {mine.length > 0 && <h3 className="mt-5 text-base text-muted">Between others</h3>}
                  <ul className="mt-3 flex flex-col gap-3">{others.map(debtRow)}</ul>
                </>
              )}
            </>
          )}
          {needMyUpi && (
            <p className="mt-4 rounded-base border-2 border-border bg-info/40 p-3 text-sm">
              <Link to="/me" className="font-semibold underline underline-offset-2">
                Add your UPI ID
              </Link>{' '}
              so reminders come with a link that pays you straight away.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2 border-t-2 max-sm:*:grow border-dashed border-border pt-4">
            <Button variant="neutral" onClick={() => openWhatsApp(summary())}>
              <MessageCircle aria-hidden="true" /> Share on WhatsApp
            </Button>
            <Button
              variant="neutral"
              onClick={async () => {
                if (await copyText(summary())) {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
              aria-live="polite"
            >
              <Copy aria-hidden="true" /> {copied ? 'Copied' : 'Copy summary'}
            </Button>
          </div>
        </section>

        <div className="flex flex-col gap-6">
          <section className="panel p-5 sm:p-6" aria-labelledby="net-title">
            <h2 id="net-title" className="text-xl">
              Everyone’s balance
            </h2>
            <p className="mt-1 text-sm text-muted">Right of the line gets money back, left of it owes.</p>
            <BalanceBars m={m} people={sortedPeople} />
          </section>
          <Payments
            m={m}
            onRecord={() =>
              setDraft({
                from: m.me?.id ?? m.members[0]!.id,
                to: '',
                amountMinor: 0,
              })
            }
          />
        </div>
      </div>

      {draft && <PaymentDialog m={m} draft={draft} onClose={() => setDraft(null)} />}
      {paying && (
        <PaySheet
          m={m}
          debt={paying}
          onClose={() => setPaying(null)}
          onPaidAnotherWay={() => {
            setPaying(null);
            setDraft({ ...paying });
          }}
        />
      )}
    </div>
  );
}

function PaymentDialog({ m, draft, onClose }: { m: GroupModel; draft: PaymentDraft; onClose: () => void }) {
  const { user } = useAuth();
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [amount, setAmount] = useState(draft.amountMinor ? toDecimalString(draft.amountMinor) : '');
  const [method, setMethod] = useState<'cash' | 'upi' | 'other'>('upi');
  const [date, setDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const people = activeMembers(m);
  const options = (exclude: string) => people.filter((p) => p.id !== exclude);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const minor = parseAmount(amount);
    if (!to || !from) return setError('Pick who paid and who got the money');
    if (from === to) return setError('Pick two different people');
    if (!minor || minor <= 0) return setError('Enter an amount');
    if (!user) return;
    await recordPayment(m, user.id, {
      from,
      to,
      amountMinor: minor,
      method,
      date,
    });
    onClose();
  };

  const select = 'h-12 w-full rounded-base border-2 border-border bg-secondary-background px-3 text-base font-semibold';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle className="text-2xl">Record a payment</DialogTitle>
            <DialogDescription>Money that changed hands outside TTMM: UPI, cash or anything else.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 xs:grid-cols-2">
            <Field label="Who paid" htmlFor="p-from">
              <select id="p-from" className={select} value={from} onChange={(e) => setFrom(e.target.value)}>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {m.name(p.id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="To" htmlFor="p-to">
              <select id="p-to" className={select} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Pick someone</option>
                {options(from).map((p) => (
                  <option key={p.id} value={p.id}>
                    {m.name(p.id)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field
            label="Amount"
            htmlFor="p-amount"
            hint={draft.amountMinor ? `They owe ${formatMoney(draft.amountMinor)}. Change it for a part payment.` : undefined}
          >
            <div className="relative">
              <span className="amount pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl" aria-hidden="true">
                ₹
              </span>
              <Input
                id="p-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="amount pl-8 text-xl"
                placeholder="0"
                autoComplete="off"
              />
            </div>
          </Field>
          <Field label="How">
            <Segmented
              label="Payment method"
              value={method}
              onChange={setMethod}
              options={[
                { value: 'upi', label: 'UPI' },
                { value: 'cash', label: 'Cash' },
                { value: 'other', label: 'Other' },
              ]}
            />
          </Field>
          <Field label="Date" htmlFor="p-date">
            <Input id="p-date" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="font-semibold text-[#B42318]">
              {error}
            </p>
          )}
          <DialogFooter className="gap-3">
            <Button type="button" variant="neutral" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Record payment</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Where you stand, and why: what you paid, minus your share, adjusted by payments. */
function YourStanding({ m }: { m: GroupModel }) {
  const me = m.me!;
  const net = m.net.get(me.id) ?? 0;
  let paid = 0;
  let share = 0;
  for (const e of m.expenses) {
    paid += e.paidBy[me.id] ?? 0;
    share += m.sharesByExpense.get(e.id)?.find((s) => s.memberId === me.id)?.owedMinor ?? 0;
  }
  let sent = 0;
  let received = 0;
  for (const s of m.settlements) {
    if (s.fromMemberId === me.id) sent += s.amountMinor;
    if (s.toMemberId === me.id) received += s.amountMinor;
  }
  const counterparts = m.debts.filter((d) => d.from === me.id || d.to === me.id).map((d) => m.name(d.from === me.id ? d.to : d.from));
  const list = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`);
  const steps: [string, number][] = [
    ['You paid', paid],
    ['Your share', -share],
    ...(sent ? ([['You sent', sent]] as [string, number][]) : []),
    ...(received ? ([['You got', -received]] as [string, number][]) : []),
  ];

  return (
    <section className={cn('panel overflow-hidden', net > 0 ? 'bg-owed' : net < 0 ? 'bg-owe' : 'bg-settled')} aria-labelledby="standing-title">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 p-5 sm:p-6">
        <div className="min-w-0">
          <h2 id="standing-title" className="text-base font-bold">
            {net > 0 ? 'You get back' : net < 0 ? 'You owe' : 'You’re all square'}
          </h2>
          {net !== 0 ? (
            <Amount minor={Math.abs(net)} className="block text-4xl sm:text-5xl" />
          ) : (
            <p className="font-heading text-3xl font-bold">₹0</p>
          )}
          <p className="mt-1 font-semibold">
            {net > 0 ? `from ${list(counterparts)}` : net < 0 ? `to ${list(counterparts)}` : 'Nothing to pay or collect here.'}
          </p>
        </div>
      </div>
      {(paid > 0 || share > 0) && (
        <dl className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t-2 border-border bg-secondary-background px-5 py-3 text-sm sm:px-6">
          {steps.map(([label, v], i) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="text-muted">
                {i > 0 && (
                  <span className="mr-1.5 font-bold" aria-hidden="true">
                    {v < 0 ? '−' : '+'}
                  </span>
                )}
                {label}
              </dt>
              <dd className="amount font-bold">{formatMoney(Math.abs(v))}</dd>
            </div>
          ))}
          <div className="flex items-baseline gap-1.5">
            <dt className="font-bold text-muted">
              <span aria-hidden="true">=</span>
              <span className="sr-only">Your balance</span>
            </dt>
            <dd className="amount font-bold">
              {net < 0 ? '−' : ''}
              {formatMoney(Math.abs(net))}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}

function DebtRow({ m, d, onPay, onRemind, onRecord }: { m: GroupModel; d: Debt; onPay: () => void; onRemind: () => void; onRecord: () => void }) {
  const iPay = d.from === m.me?.id;
  const iGet = d.to === m.me?.id;
  const person = (id: string) => (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <PersonDot name={m.memberById.get(id)?.displayName ?? '?'} index={m.members.findIndex((x) => x.id === id)} size="sm" />
      <span className="truncate font-semibold">{m.name(id)}</span>
    </span>
  );
  return (
    <li className={cn('rounded-base border-2 border-border p-3 sm:p-4', iPay ? 'bg-[#FFE3E3]' : iGet ? 'bg-[#DDF8EC]' : 'bg-secondary-background')}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          {person(d.from)}
          <span className="inline-flex items-center gap-1 text-sm text-muted">
            {iPay ? 'pay' : 'pays'} <ArrowRight className="size-4" aria-hidden="true" />
          </span>
          {person(d.to)}
        </div>
        <Amount minor={d.amountMinor} className="shrink-0 text-xl sm:text-2xl" />
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2 max-sm:*:grow">
        {iPay ? (
          <>
            <Button size="sm" variant="neutral" onClick={onRecord}>
              <Check aria-hidden="true" /> Paid already
            </Button>
            <Button size="sm" onClick={onPay}>
              <IndianRupee aria-hidden="true" /> Pay {formatMoney(d.amountMinor)}
            </Button>
          </>
        ) : iGet ? (
          <>
            <Button size="sm" variant="neutral" onClick={onRemind}>
              <MessageCircle aria-hidden="true" /> Remind
            </Button>
            <Button size="sm" onClick={onRecord}>
              <Check aria-hidden="true" /> Got paid
            </Button>
          </>
        ) : (
          <Button size="sm" variant="neutral" onClick={onRecord}>
            <HandCoins aria-hidden="true" /> Record payment
          </Button>
        )}
      </div>
    </li>
  );
}

/** One bar per person from a centre line: right (green) gets money back, left (red) owes. */
function BalanceBars({ m, people }: { m: GroupModel; people: GroupModel['members'] }) {
  const max = Math.max(1, ...people.map((p) => Math.abs(m.net.get(p.id) ?? 0)));
  return (
    <ul className="mt-4 flex flex-col gap-4">
      {people.map((p) => {
        const n = m.net.get(p.id) ?? 0;
        const isMe = p.id === m.me?.id;
        const pct = (Math.abs(n) / max) * 50;
        return (
          <li key={p.id} className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2">
              <PersonDot name={p.displayName} index={m.members.indexOf(p)} size="sm" />
              <span className="min-w-0 flex-1 truncate font-semibold">{isMe ? `${p.displayName} (you)` : p.displayName}</span>
              <span className="shrink-0 text-sm">
                {n === 0 ? (
                  <span className="text-muted">settled</span>
                ) : (
                  <>
                    <span className="text-muted">{n > 0 ? (isMe ? 'you get back' : 'gets back') : isMe ? 'you owe' : 'owes'} </span>
                    <Amount minor={Math.abs(n)} className="font-bold" />
                  </>
                )}
              </span>
            </span>
            <span className="relative h-3 rounded-full border-2 border-border bg-background" aria-hidden="true">
              <span className="absolute inset-y-[-4px] left-1/2 w-0.5 -translate-x-1/2 bg-foreground" />
              {n !== 0 && (
                <span
                  className={cn(
                    'absolute inset-y-0 border-border',
                    n > 0 ? 'left-1/2 rounded-r-full border-l-0 bg-owed' : 'right-1/2 rounded-l-full bg-owe',
                  )}
                  style={{ width: `${Math.max(pct, 2)}%` }}
                />
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Payments recorded so far, newest first. */
function Payments({ m, onRecord }: { m: GroupModel; onRecord: () => void }) {
  const [all, setAll] = useState(false);
  const list = [...m.settlements].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const shown = all ? list : list.slice(0, 5);
  const METHOD = { upi: 'UPI', cash: 'Cash', other: 'Other' } as const;
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="payments-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="payments-title" className="text-xl">
          Payments
        </h2>
        <Button size="sm" variant="neutral" onClick={onRecord}>
          <HandCoins aria-hidden="true" /> Record a payment
        </Button>
      </div>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No one has paid anyone back yet. Payments you record show here.</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y-2 divide-dashed divide-border">
          {shown.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-base border-2 border-border bg-owed" aria-hidden="true">
                <HandCoins className="size-5" strokeWidth={2.5} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">
                  {m.name(s.fromMemberId)} paid {m.name(s.toMemberId)}
                </span>
                <span className="block text-sm text-muted">
                  {formatDate(s.date, { weekday: false })} · {METHOD[s.method]}
                </span>
              </span>
              <Amount minor={s.amountMinor} className="shrink-0 font-bold" />
            </li>
          ))}
        </ul>
      )}
      {list.length > 5 && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </Button>
      )}
    </section>
  );
}
