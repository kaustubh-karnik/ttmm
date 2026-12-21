import { computeItemizedBill, type ItemizedBill } from '@ttmm/domain';
import { Amount } from '@/components/Money';
import { Stub } from '@/components/Stub';
import { cn } from '@/lib/utils';

const PEOPLE: Record<string, { name: string; color: string }> = {
  k: { name: 'Kaustubh', color: 'bg-main' },
  r: { name: 'Rohan', color: 'bg-accent' },
  a: { name: 'Aditi', color: 'bg-owed' },
  s: { name: 'Sneha', color: 'bg-info' },
};

const BILL: ItemizedBill = {
  items: [
    { id: 'pizza', name: 'Pizza', qty: 1, unitMinor: 67500, rule: { type: 'equal', memberIds: ['k', 'r', 'a'] } },
    { id: 'beer', name: 'Beer', qty: 2, unitMinor: 18000, rule: { type: 'equal', memberIds: ['r', 's'] } },
    { id: 'dessert', name: 'Dessert', qty: 1, unitMinor: 15000, rule: { type: 'equal', memberIds: ['k'] } },
  ],
  chargesMinor: 12000,
};
const RESULT = computeItemizedBill(BILL);

function Dot({ id }: { id: string }) {
  const p = PEOPLE[id]!;
  return (
    <span
      title={p.name}
      className={cn('grid size-6 place-items-center rounded-full border-2 border-border text-[10px] font-bold', p.color)}
    >
      {p.name[0]}
    </span>
  );
}

/**
 * A real itemized bill, computed by the same split engine the app uses,
 * drawn as a torn bill stub. Used as the sign-in hero.
 */
export function SampleBill({ className }: { className?: string }) {
  return (
    <figure className={cn('relative', className)} aria-label="Example: a hotel lunch split item by item">
      <span className="absolute -top-4 right-4 z-10 rotate-[4deg] rounded-full border-2 border-border bg-accent px-3 py-1 font-heading text-sm font-bold shadow-shadow">
        Tax split equally
      </span>
      <Stub>
        <div className="flex items-start justify-between gap-3 p-5 pb-4">
          <div>
            <p className="text-sm font-semibold text-muted">Goa trip</p>
            <p className="font-heading text-xl font-bold xs:text-2xl">Day 3 · Hotel lunch</p>
          </div>
          <Amount minor={RESULT.totalMinor} className="shrink-0 text-2xl whitespace-nowrap" />
        </div>
        <ul className="flex flex-col gap-2.5 px-5 pb-4">
          {BILL.items.map((it) => (
            <li key={it.id} className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 font-semibold">
                {it.name}
                {it.qty > 1 && <span className="text-muted"> ×{it.qty}</span>}
              </span>
              <span className="flex -space-x-1.5 self-center" aria-label={`Shared by ${it.rule.type === 'equal' ? it.rule.memberIds.map((m) => PEOPLE[m]!.name).join(', ') : ''}`}>
                {it.rule.type === 'equal' && it.rule.memberIds.map((m) => <Dot key={m} id={m} />)}
              </span>
              <Amount minor={it.qty * it.unitMinor} className="w-20 text-right" />
            </li>
          ))}
          <li className="flex items-baseline gap-3 text-muted">
            <span className="flex-1 font-semibold">GST &amp; service</span>
            <Amount minor={BILL.chargesMinor ?? 0} className="w-20 text-right" />
          </li>
        </ul>
        <div className="perforation mx-5" />
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 p-5 pt-4">
          {RESULT.participants.map((id) => (
            <li key={id} className="flex items-baseline gap-2">
              <span className="self-center"><Dot id={id} /></span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{PEOPLE[id]!.name}</span>
              <Amount minor={RESULT.owed.get(id) ?? 0} />
            </li>
          ))}
        </ul>
      </Stub>
    </figure>
  );
}
