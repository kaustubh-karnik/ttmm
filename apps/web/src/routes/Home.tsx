import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, Plus, Users, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { PersonDot } from '@/components/kit';
import { Stub } from '@/components/Stub';
import { buttonVariants } from '@/components/ui/button';
import { useAllGroups, type PersonBalance } from '@/data/group';
import { GroupCard } from '@/routes/groups/GroupsPage';
import { cn } from '@/lib/utils';

/** Overall balance across all your groups, as a saffron bill stub. */
export function OverallStub({ getBackMinor, oweMinor }: { getBackMinor: number; oweMinor: number }) {
  const net = getBackMinor - oweMinor;
  return (
    <Stub tone="main" aria-labelledby="overall-title">
      <div className="p-5 sm:p-6">
        <h2 id="overall-title" className="text-base font-bold">
          Overall
        </h2>
        <Amount minor={Math.abs(net)} className="mt-1 block text-5xl sm:text-6xl" />
        <p className="mt-1 font-semibold">
          {net > 0 ? 'Friends owe you in total' : net < 0 ? 'You owe in total' : 'You’re all square with everyone'}
        </p>
      </div>
      <div className="perforation mx-5 sm:mx-6" />
      <dl className="grid grid-cols-2 divide-x-2 divide-dashed divide-border">
        <div className="flex flex-col gap-1 p-5 sm:px-6">
          <dt className="flex items-center gap-1.5 text-sm font-semibold">
            <span className="grid size-5 place-items-center rounded-full border-2 border-border bg-owed">
              <ArrowDownLeft className="size-3" strokeWidth={3.5} aria-hidden="true" />
            </span>
            You get back
          </dt>
          <dd>
            <Amount minor={getBackMinor} className="text-2xl" />
          </dd>
        </div>
        <div className="flex flex-col gap-1 p-5 sm:px-6">
          <dt className="flex items-center gap-1.5 text-sm font-semibold">
            <span className="grid size-5 place-items-center rounded-full border-2 border-border bg-owe">
              <ArrowUpRight className="size-3" strokeWidth={3.5} aria-hidden="true" />
            </span>
            You owe
          </dt>
          <dd>
            <Amount minor={oweMinor} className="text-2xl" />
          </dd>
        </div>
      </dl>
    </Stub>
  );
}

/** Everyone you owe or who owes you, across all groups (like a friends list). */
function PeoplePanel({ people }: { people: PersonBalance[] }) {
  return (
    <section className="panel flex flex-col p-5 sm:p-6" aria-labelledby="people-title">
      <h2 id="people-title" className="text-xl">
        Who owes whom
      </h2>
      {people.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
          <span className="grid size-12 place-items-center rounded-full border-2 border-border bg-owed" aria-hidden="true">
            <Check className="size-6" strokeWidth={3} />
          </span>
          <p className="font-heading text-lg font-bold">No one owes anyone</p>
          <p className="max-w-[32ch] text-sm text-muted">When someone pays for the group, who owes them shows up here.</p>
        </div>
      ) : (
        <ul className="mt-2 flex flex-col divide-y-2 divide-dashed divide-border">
          {people.slice(0, 6).map((p) => {
            const top = p.groups[0];
            const where = p.groups.length > 1 ? `across ${p.groups.length} groups` : top ? `in ${top.emoji} ${top.name}` : '';
            return (
              <li key={p.key}>
                <Link
                  to={top ? `/groups/${top.groupId}/balances` : '/groups'}
                  className="-mx-2 flex items-center gap-3 rounded-base px-2 py-3 transition-colors hover:bg-background"
                >
                  <PersonDot name={p.name} index={p.index} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-heading text-lg font-bold">{p.name}</span>
                    <span className="block truncate text-sm text-muted">{where}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end text-right">
                    <span className="text-xs font-semibold">{p.netMinor > 0 ? 'owes you' : 'you owe'}</span>
                    <span className={cn('rounded-base border-2 border-border px-1.5', p.netMinor > 0 ? 'bg-owed' : 'bg-owe')}>
                      <Amount minor={Math.abs(p.netMinor)} />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const SETUP_HIDDEN = 'ttmm.setupHidden';
const installed = () => typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches;

function Step({ done, title, children }: { done: boolean; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-2 border-border', done ? 'bg-owed' : 'bg-secondary-background')}
      >
        {done && <Check className="size-4" strokeWidth={3.5} aria-hidden="true" />}
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <p className={cn('font-heading text-lg leading-snug font-bold', done && 'text-muted line-through decoration-2')}>
          {title}
          <span className="sr-only">{done ? ' (done)' : ' (to do)'}</span>
        </p>
        {!done && children}
      </div>
    </li>
  );
}

/** A short setup list. Goes away once everything is done, or when you hide it. */
function SetupPanel({ hasUpi, hasGroup }: { hasUpi: boolean; hasGroup: boolean }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(SETUP_HIDDEN) === '1');
  const isInstalled = installed();
  const left = [!hasUpi, !hasGroup, !isInstalled].filter(Boolean).length;
  if (hidden || left === 0) return null;
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="setup-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="setup-title" className="text-xl">
            Get set up
          </h2>
          <p className="text-sm text-muted">
            {left} thing{left === 1 ? '' : 's'} left
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem(SETUP_HIDDEN, '1');
            setHidden(true);
          }}
          className="tap -mt-2 -mr-2 grid place-items-center rounded-base text-muted hover:text-foreground"
          aria-label="Hide the setup list"
        >
          <X className="size-5" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
      <ol className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Step done title="Sign in with Google" />
        <Step done={hasUpi} title="Add your UPI ID">
          <p className="text-sm text-muted">So friends can pay you straight from a WhatsApp link.</p>
          <Link to="/me" className={cn(buttonVariants({ variant: 'neutral', size: 'sm' }), 'self-start max-sm:w-full')}>
            Add UPI ID
          </Link>
        </Step>
        <Step done={hasGroup} title="Create your first group">
          <p className="text-sm text-muted">Trips get day-by-day expenses, like “Day 3 · Hotel lunch”.</p>
        </Step>
        <Step done={isInstalled} title="Install TTMM on your phone">
          <p className="text-sm text-muted">In your browser menu, choose “Add to Home screen”. It works offline after that.</p>
        </Step>
      </ol>
    </section>
  );
}

/** Home: where you stand overall and with each person, your recent groups, and a setup list. */
export function HomePage() {
  const { user } = useAuth();
  const first = user?.name.split(' ')[0] ?? 'there';
  const all = useAllGroups();
  const groups = all?.groups;
  const hasGroups = !!groups?.length;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <header>
        <h1 className="text-4xl sm:text-5xl">Hi {first}</h1>
        <p className="mt-1 text-lg text-muted">Here’s where you stand with everyone.</p>
      </header>

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <OverallStub getBackMinor={all?.getBackMinor ?? 0} oweMinor={all?.oweMinor ?? 0} />
        {hasGroups && <PeoplePanel people={all!.people} />}
      </div>

      <SetupPanel hasUpi={!!user?.upiId} hasGroup={hasGroups} />

      {groups && groups.length > 0 ? (
        <section className="flex flex-col gap-4" aria-labelledby="groups-title">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <h2 id="groups-title" className="text-2xl">
              Recent groups
            </h2>
            <div className="flex gap-2">
              <Link to="/groups/new" className={buttonVariants({ variant: 'neutral', size: 'sm' })}>
                <Plus aria-hidden="true" /> New group
              </Link>
              {groups.length > 3 && (
                <Link to="/groups" className={buttonVariants({ variant: 'neutral', size: 'sm' })}>
                  All {groups.length} <ArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
          {/* 3 on phones, 4 (two rows of two) on tablets, 6 (two rows of three) on wide screens */}
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {groups.slice(0, 6).map((s, i) => (
              <GroupCard key={s.group.id} s={s} className={cn(i === 3 && 'hidden sm:flex', i >= 4 && 'hidden xl:flex')} />
            ))}
          </ul>
        </section>
      ) : (
        groups && (
          <section className="panel flex flex-col items-center gap-4 px-6 py-10 text-center" aria-labelledby="groups-title">
            <span className="grid size-16 place-items-center rounded-full border-2 border-border bg-accent shadow-shadow">
              <Users className="size-8" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <div>
              <h2 id="groups-title" className="text-2xl">
                No groups yet
              </h2>
              <p className="mx-auto mt-1 max-w-[36ch] text-muted">Start one for a trip, your flat or tonight’s dinner, then add the friends who were there.</p>
            </div>
            <Link to="/groups/new" className={buttonVariants({ size: 'lg' })}>
              Create a group
            </Link>
          </section>
        )
      )}
    </div>
  );
}
