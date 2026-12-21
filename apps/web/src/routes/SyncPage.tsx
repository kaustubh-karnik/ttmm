import { formatMoney, schemas } from '@ttmm/domain';
import { FlaskConical, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { useSyncSummary } from '@/components/SyncBadge';
import { Button } from '@/components/ui/button';
import { db, getMeta } from '@/data/db';
import { useLiveQuery } from '@/data/hooks';
import { newId, save } from '@/data/repo';
import { syncEngine } from '@/data/sync';
import { cn } from '@/lib/utils';

const ENTITY_LABEL: Record<schemas.EntityName, [string, string]> = {
  groups: ['group', 'Groups'],
  group_members: ['member', 'Members'],
  expenses: ['expense', 'Expenses'],
  expense_items: ['bill item', 'Bill items'],
  expense_item_splits: ['item split', 'Item splits'],
  expense_shares: ['share', 'Shares'],
  settlements: ['payment', 'Payments'],
  comments: ['comment', 'Comments'],
  activity: ['activity', 'Activity'],
  expense_photos: ['bill photo', 'Bill photos'],
};

function describe(row: Record<string, unknown>) {
  return String(row.name ?? row.description ?? row.displayName ?? row.text ?? row.id).slice(0, 60);
}

function ago(iso: string | null) {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Sync details: what's waiting to upload, what's stored here, and anything the server refused. */
export function SyncPage() {
  const s = useSyncSummary();
  const outbox = useLiveQuery(() => db.outbox.orderBy('seq').toArray(), [], []);
  const problems = useLiveQuery(() => db.problems.orderBy('id').reverse().toArray(), [], []);
  const counts = useLiveQuery(
    () => Promise.all(schemas.entityNames.map(async (e) => [e, await db.entity(e).filter((r) => !r.deleted).count()] as const)),
    [],
    [],
  );
  const cursor = useLiveQuery(() => getMeta<number>('cursor', 0), [], 0);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <header>
        <h1 className="text-4xl sm:text-5xl">Sync</h1>
        <p className="mt-1 text-lg text-muted">Everything is saved on this device first, then sent to the server when you’re online.</p>
      </header>

      <section className="panel flex flex-wrap items-center gap-5 p-5 sm:p-6" aria-labelledby="sync-state">
        <span className={cn('grid size-14 shrink-0 place-items-center rounded-full border-2 border-border shadow-shadow', s.tone)}>
          <s.Icon className={cn('size-7', s.spin && 'motion-safe:animate-spin')} strokeWidth={2.5} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="sync-state" className="text-2xl" aria-live="polite">
            {s.label}
          </h2>
          <p className="text-muted">
            Last synced {ago(s.status.lastSyncedAt)}.{' '}
            {s.status.live ? 'Live updates are on.' : 'Live updates are off; checking every minute.'}
          </p>
          {s.status.lastError && <p className="mt-1 font-semibold">Last error: {s.status.lastError}</p>}
        </div>
        <Button variant="neutral" onClick={() => void syncEngine.syncNow()} disabled={s.status.state === 'syncing'}>
          <RefreshCw aria-hidden="true" /> Sync now
        </Button>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="outbox-title">
        <h2 id="outbox-title" className="text-xl">
          Waiting to upload
        </h2>
        {outbox.length === 0 ? (
          <p className="mt-2 text-muted">Nothing. Everything on this device is on the server.</p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y-2 divide-dashed divide-border">
            {outbox.map((op) => (
              <li key={op.seq} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span className="min-w-0">
                  <b className="font-heading">{op.kind === 'delete' ? 'Delete' : op.baseVersion === 0 ? 'New' : 'Edit'}</b>{' '}
                  {ENTITY_LABEL[op.entity][0]}: {describe(op.row)}
                </span>
                <span className="text-sm text-muted">{ago(op.queuedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {problems.length > 0 && (
        <section className="panel p-5 sm:p-6" aria-labelledby="problems-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="problems-title" className="text-xl">
              Changes the server didn’t accept
            </h2>
            <Button variant="ghost" size="sm" onClick={() => void db.problems.clear()}>
              <Trash2 aria-hidden="true" /> Clear list
            </Button>
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {problems.map((p) => (
              <li key={p.id} className={cn('rounded-base border-2 border-border px-3 py-2', p.kind === 'rejected' ? 'bg-[#fff0f0]' : 'bg-[#fffbea]')}>
                <b className="font-heading">{p.kind === 'rejected' ? 'Not saved' : 'Needs a look'}</b>{' '}
                <span className="text-sm">
                  ({ENTITY_LABEL[p.entity as schemas.EntityName]?.[0] ?? p.entity}, {ago(p.at)}): {p.reason}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel p-5 sm:p-6" aria-labelledby="local-title">
        <h2 id="local-title" className="text-xl">
          On this device
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {counts.map(([e, n]) => (
            <div key={e} className="rounded-base border-2 border-border px-3 py-2">
              <dt className="text-sm text-muted">{ENTITY_LABEL[e][1]}</dt>
              <dd className="amount text-2xl">{n}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted">Server change number this device has reached: {cursor}</p>
      </section>

      {import.meta.env.DEV && <TestData />}
    </div>
  );
}

/** Development only: make real synced rows before the group and expense screens exist. */
function TestData() {
  const { user } = useAuth();
  const groups = useLiveQuery(() => db.groups.filter((g) => !g.deleted).toArray(), [], []);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const latest = [...groups].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0];

  const createTrip = async () => {
    setBusy(true);
    try {
      const g = newId();
      const today = new Date().toISOString().slice(0, 10);
      await save('groups', { id: g, groupId: g, name: `Test trip ${new Date().toLocaleTimeString('en-IN', { timeStyle: 'short' })}`, type: 'trip', emoji: '🏖️', startDate: today, createdBy: user.id });
      await save('group_members', { id: newId(), groupId: g, userId: user.id, displayName: user.name, role: 'owner' });
      for (const name of ['Rohan', 'Aditi']) await save('group_members', { id: newId(), groupId: g, userId: null, displayName: name, status: 'placeholder' });
    } finally {
      setBusy(false);
    }
  };

  const addExpense = async () => {
    if (!latest) return;
    setBusy(true);
    try {
      const members = (await db.group_members.where('groupId').equals(latest.id).toArray()).filter((m) => !m.deleted);
      const me = members.find((m) => m.userId === user.id) ?? members[0]!;
      const amountMinor = (Math.floor(Math.random() * 2000) + 100) * 100 + 50;
      await save('expenses', {
        id: newId(),
        groupId: latest.id,
        description: ['Hotel lunch', 'Cab to the beach', 'Scooter rent', 'Dinner'][Math.floor(Math.random() * 4)],
        date: new Date().toISOString().slice(0, 10),
        dayNumber: 1,
        amountMinor,
        mode: 'simple',
        splitType: 'equal',
        participantMemberIds: members.map((m) => m.id),
        paidBy: { [me.id]: amountMinor },
        createdBy: user.id,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-panel border-2 border-dashed border-border p-5 sm:p-6" aria-labelledby="test-title">
      <h2 id="test-title" className="flex items-center gap-2 text-xl">
        <FlaskConical className="size-5" aria-hidden="true" /> Test data
      </h2>
      <p className="mt-1 text-muted">
        Only in development. Makes real rows that sync, so you can try offline mode before the group and expense screens exist.
      </p>
      <div className="mt-4 flex flex-wrap gap-3 max-sm:*:grow">
        <Button variant="neutral" disabled={busy} onClick={createTrip}>
          Create a test trip
        </Button>
        <Button variant="neutral" disabled={busy || !latest} onClick={addExpense}>
          Add an expense to {latest ? `“${latest.name}”` : 'a trip'}
        </Button>
      </div>
      {latest && <LatestExpenses groupId={latest.id} />}
    </section>
  );
}

function LatestExpenses({ groupId }: { groupId: string }) {
  const rows = useLiveQuery(
    () => db.expenses.where('groupId').equals(groupId).filter((e) => !e.deleted).reverse().sortBy('createdAt'),
    [groupId],
    [],
  );
  const pending = useLiveQuery(async () => new Set((await db.outbox.toArray()).map((o) => o.rowId)), [], new Set<string>());
  if (!rows.length) return null;
  return (
    <ul className="mt-4 flex flex-col gap-1.5">
      {rows.slice(0, 5).map((e) => (
        <li key={e.id} className="flex items-baseline justify-between gap-3">
          <span>
            {e.description}
            {pending.has(e.id) && <span className="ml-2 text-sm text-muted">(on this device only)</span>}
          </span>
          <span className="amount">{formatMoney(e.amountMinor)}</span>
        </li>
      ))}
    </ul>
  );
}
