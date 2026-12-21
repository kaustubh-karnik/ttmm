import { UserPlus } from 'lucide-react';
import { Link, NavLink, Outlet, useMatch, useOutletContext, useParams } from 'react-router';
import { BalanceChip } from '@/components/Money';
import { EmptyState, PersonDot } from '@/components/kit';
import { buttonVariants } from '@/components/ui/button';
import { useGroup, type GroupModel } from '@/data/group';
import { formatDateRange } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Amount } from '@/components/Money';
import { GROUP_TYPE_LABEL } from './GroupsPage';

export const useGroupModel = () => useOutletContext<GroupModel>();

/** Group header (emoji, name, dates, people, your balance) and the tab bar. */
export function GroupLayout() {
  const { groupId } = useParams();
  const m = useGroup(groupId);
  // Adding, viewing or editing an expense is a focused screen: just a way back to the group.
  const onExpense = useMatch('/groups/:groupId/expenses/*');

  if (m === undefined) return <div className="min-h-60" aria-busy="true" />;
  if (m === null)
    return (
      <EmptyState
        icon="🔍"
        title="Group not found"
        action={
          <Link to="/groups" className={buttonVariants({ variant: 'neutral' })}>
            Back to groups
          </Link>
        }
      >
        It may have been deleted, or you were removed from it.
      </EmptyState>
    );

  const g = m.group;
  const myNet = m.me ? (m.net.get(m.me.id) ?? 0) : 0;
  const dates = g.type === 'trip' ? formatDateRange(g.startDate, g.endDate) : null;
  const shown = m.members.filter((x) => x.status !== 'left');
  const tabs = [
    { to: '', label: 'Expenses', end: true },
    { to: 'balances', label: 'Balances' },
    { to: 'people', label: `People · ${shown.length}` },
    { to: 'settings', label: 'Settings' },
  ];

  if (onExpense)
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <Link to={`/groups/${g.id}`} className="tap -ml-1 flex min-w-0 items-center gap-2 self-start rounded-base px-1 font-semibold text-muted hover:text-foreground">
          <span aria-hidden="true">←</span>
          <span aria-hidden="true">{g.emoji}</span>
          <span className="truncate">{g.name}</span>
        </Link>
        <Outlet context={m} />
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 xl:max-w-6xl">
      <header className="flex flex-col gap-5">
        <Link to="/groups" className="tap -ml-1 self-start rounded-base px-1 font-semibold text-muted hover:text-foreground">
          ← Groups
        </Link>
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-panel border-2 border-border bg-accent text-4xl shadow-shadow" aria-hidden="true">
            {g.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-3xl break-words sm:text-5xl">{g.name}</h1>
            <p className="mt-1 text-muted">
              {GROUP_TYPE_LABEL[g.type]}
              {dates && ` · ${dates}`} · <Amount minor={m.totalSpentMinor} /> spent
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Link to="people" className="flex items-center rounded-full" aria-label={`${shown.length} people. See everyone`}>
            {shown.slice(0, 6).map((p, i) => (
              <PersonDot key={p.id} name={p.displayName} index={m.members.indexOf(p)} className={cn(i > 0 && '-ml-2.5')} />
            ))}
            {shown.length > 6 && <span className="-ml-2.5 grid size-10 place-items-center rounded-full border-2 border-border bg-secondary-background text-sm font-bold">+{shown.length - 6}</span>}
          </Link>
          {m.me && (
            <>
              <BalanceChip className="sm:hidden" netMinor={myNet} labelOverride={myNet > 0 ? 'You get back' : myNet < 0 ? 'You owe' : 'You’re settled up'} />
              <BalanceChip className="hidden sm:inline-flex" netMinor={myNet} size="lg" labelOverride={myNet > 0 ? 'You get back' : myNet < 0 ? 'You owe' : 'You’re settled up'} />
            </>
          )}
          {/* Add expense lives in the tab bar, rail and sidebar (it opens this group's form). */}
          <div className="ml-auto flex gap-2">
            <Link to="people" className={buttonVariants({ variant: 'neutral', className: 'max-sm:size-11 max-sm:px-0' })} aria-label="Invite people">
              <UserPlus aria-hidden="true" /> <span className="max-sm:sr-only">Invite</span>
            </Link>
          </div>
        </div>
      </header>

      <nav aria-label="Group sections" className="grid grid-cols-4 gap-1 shadow-[inset_0_-2px_0_var(--border)] sm:-mx-1 sm:flex sm:px-1">
        {tabs.map((t) => (
          <NavLink
            key={t.label}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-12 min-w-0 items-center justify-center rounded-t-base border-2 px-1 text-center font-heading text-sm leading-tight font-bold whitespace-nowrap sm:shrink-0 sm:text-base sm:px-4',
                isActive ? 'border-border border-b-background bg-background' : 'border-transparent text-muted hover:text-foreground',
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>

      <Outlet context={m} />
    </div>
  );
}
