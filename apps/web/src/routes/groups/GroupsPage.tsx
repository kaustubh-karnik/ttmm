import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Amount, BalanceChip } from '@/components/Money';
import { EmptyState, PageHeader, PersonDot } from '@/components/kit';
import { buttonVariants } from '@/components/ui/button';
import { useAllGroups, type GroupSummary } from '@/data/group';
import { formatDateRange } from '@/lib/dates';
import { cn } from '@/lib/utils';

export const GROUP_TYPE_LABEL = { trip: 'Trip', home: 'Home', couple: 'Couple', friend: 'Friend', other: 'Group' } as const;

const balanceLabel = (n: number) => (n > 0 ? 'You get back' : n < 0 ? 'You owe' : 'Settled up');

/** A group as a card: what it is, who's in it, what was spent, and where you stand. */
export function GroupCard({ s, className }: { s: GroupSummary; className?: string }) {
  const g = s.group;
  const dates = g.type === 'trip' ? formatDateRange(g.startDate, g.endDate) : null;
  const shown = s.people.slice(0, 5);
  return (
    <li className={cn('flex', className)}>
      <Link to={`/groups/${g.id}`} className="panel press flex w-full flex-col overflow-hidden">
        <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-base border-2 border-border bg-accent text-2xl" aria-hidden="true">
              {g.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-heading text-xl leading-tight font-bold break-words">{g.name}</span>
              <span className="mt-0.5 block text-sm text-muted">
                {GROUP_TYPE_LABEL[g.type]}
                {dates && ` · ${dates}`}
              </span>
            </span>
          </div>
          <div className="mt-auto flex items-center gap-3">
            <span className="flex" aria-label={`${s.memberCount} ${s.memberCount === 1 ? 'person' : 'people'}`} role="img">
              {shown.map((p, i) => (
                <PersonDot key={p.id} name={p.name} index={p.index} size="sm" className={cn(i > 0 && '-ml-2')} />
              ))}
              {s.people.length > shown.length && (
                <span className="-ml-2 grid size-7 place-items-center rounded-full border-2 border-border bg-secondary-background text-[0.7rem] font-bold" aria-hidden="true">
                  +{s.people.length - shown.length}
                </span>
              )}
            </span>
            <span className="text-sm text-muted">
              {s.expenseCount ? (
                <>
                  <Amount minor={s.totalSpentMinor} /> spent
                </>
              ) : (
                'No expenses yet'
              )}
            </span>
          </div>
        </div>
        <div className="perforation mx-4 sm:mx-5" />
        <div className="px-4 py-3 sm:px-5">
          <BalanceChip netMinor={s.myNetMinor} labelOverride={balanceLabel(s.myNetMinor)} />
        </div>
      </Link>
    </li>
  );
}

export function GroupGrid({ groups, label }: { groups: GroupSummary[]; label?: string }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label={label}>
      {groups.map((s) => (
        <GroupCard key={s.group.id} s={s} />
      ))}
    </ul>
  );
}

export function GroupsPage() {
  const all = useAllGroups();
  const open = all?.groups.filter((s) => s.myNetMinor !== 0) ?? [];
  const settled = all?.groups.filter((s) => s.myNetMinor === 0) ?? [];
  // Headings only help with enough groups to tell apart; a few groups read better as one grid.
  const split = open.length > 0 && settled.length > 0 && open.length + settled.length >= 5;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader title="Groups">
        <Link to="/groups/new" className={buttonVariants()}>
          <Plus aria-hidden="true" /> New group
        </Link>
      </PageHeader>
      {!all ? (
        <div className="min-h-40" aria-busy="true" />
      ) : all.groups.length === 0 ? (
        <EmptyState
          icon="🧳"
          title="No groups yet"
          action={
            <Link to="/groups/new" className={buttonVariants({ size: 'lg' })}>
              Create a group
            </Link>
          }
        >
          A group is a trip, your flat, or a regular dinner crew. Add the people, then add what everyone spent.
        </EmptyState>
      ) : split ? (
        <>
          <section aria-labelledby="open-title" className="flex flex-col gap-4">
            <h2 id="open-title" className="px-1 text-2xl">
              Not settled <span className="font-sans text-lg font-semibold text-muted">· {open.length}</span>
            </h2>
            <GroupGrid groups={open} />
          </section>
          <section aria-labelledby="settled-title" className="flex flex-col gap-4">
            <h2 id="settled-title" className="px-1 text-2xl">
              Settled up <span className="font-sans text-lg font-semibold text-muted">· {settled.length}</span>
            </h2>
            <GroupGrid groups={settled} />
          </section>
        </>
      ) : (
        <GroupGrid groups={[...open, ...settled]} label="Your groups" />
      )}
    </div>
  );
}
