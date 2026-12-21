import { Activity, HandCoins, Pencil, Plus, Trash2, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { EmptyState, PageHeader, PersonDot } from '@/components/kit';
import { db, type ActivityLocal, type GroupLocal, type MemberLocal } from '@/data/db';
import { useLiveQuery } from '@/data/hooks';
import { formatDate, timeAgo } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** 'Today', 'Yesterday' or a date, in this device's time zone. */
function dayLabel(iso: string | undefined): string {
  if (!iso) return 'Earlier';
  const d = new Date(iso);
  const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (key(d) === key(today)) return 'Today';
  if (key(d) === key(yesterday)) return 'Yesterday';
  return formatDate(key(d));
}

type Kind = 'expenses' | 'payments' | 'people';

/** How each kind of change looks: an icon on a colour, and which filter it belongs to. */
const TYPES: Record<string, { Icon: LucideIcon; bg: string; kind: Kind; noun: string }> = {
  expense_added: { Icon: Plus, bg: 'bg-main', kind: 'expenses', noun: 'adds' },
  expense_edited: { Icon: Pencil, bg: 'bg-info', kind: 'expenses', noun: 'edits' },
  expense_deleted: { Icon: Trash2, bg: 'bg-owe', kind: 'expenses', noun: 'deletes' },
  settlement: { Icon: HandCoins, bg: 'bg-owed', kind: 'payments', noun: 'payments' },
  member_added: { Icon: UserPlus, bg: 'bg-accent', kind: 'people', noun: 'changes' },
  member_removed: { Icon: UserMinus, bg: 'bg-settled', kind: 'people', noun: 'changes' },
  group_created: { Icon: Users, bg: 'bg-accent', kind: 'people', noun: 'changes' },
};
const typeOf = (t: string) => TYPES[t] ?? { Icon: Activity, bg: 'bg-settled', kind: 'people' as Kind, noun: 'changes' };

const FILTERS: { id: 'all' | Kind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'payments', label: 'Payments' },
  { id: 'people', label: 'People' },
];

interface Row {
  a: ActivityLocal;
  group: GroupLocal;
  actor: MemberLocal | undefined;
  memberIndex: number;
  /** The same change made again (e.g. one bill edited 4 times in a row) shows once, with a count. */
  count: number;
}

/** "Edited “Dinner”" reads as "You edited “Dinner”" after the person's name. */
const verbPhrase = (a: ActivityLocal) => `${a.summary.charAt(0).toLowerCase()}${a.summary.slice(1)}`;

/** What happened across all your groups, newest first. */
export function ActivityPage() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const data = useLiveQuery(async () => {
    const [items, groups, members] = await Promise.all([db.activity.toArray(), db.groups.toArray(), db.group_members.toArray()]);
    const groupById = new Map(groups.filter((g) => !g.deleted).map((g) => [g.id, g]));
    const sorted = items
      .filter((a) => !a.deleted && groupById.has(a.groupId))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, 300);
    const rows: Row[] = [];
    for (const a of sorted) {
      const prev = rows.at(-1);
      // Fold repeats: same person, same change, same thing, same day.
      if (
        prev &&
        prev.a.type === a.type &&
        prev.a.actorId === a.actorId &&
        prev.a.refId &&
        prev.a.refId === a.refId &&
        dayLabel(prev.a.createdAt) === dayLabel(a.createdAt)
      ) {
        prev.count++;
        continue;
      }
      const actor = members.find((x) => x.groupId === a.groupId && x.userId === a.actorId);
      const memberIndex = members
        .filter((x) => x.groupId === a.groupId && !x.deleted)
        .sort((x, y) => (x.createdAt ?? '').localeCompare(y.createdAt ?? ''))
        .findIndex((x) => x.id === actor?.id);
      rows.push({ a, group: groupById.get(a.groupId)!, actor, memberIndex, count: 1 });
    }
    return rows;
  }, []);

  const shown = useMemo(() => (data ?? []).filter((r) => filter === 'all' || typeOf(r.a.type).kind === filter), [data, filter]);
  const days = useMemo(() => {
    const out = new Map<string, Row[]>();
    for (const r of shown) {
      const k = dayLabel(r.a.createdAt);
      out.set(k, [...(out.get(k) ?? []), r]);
    }
    return [...out];
  }, [shown]);

  if (data && data.length === 0)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <PageHeader title="Activity" />
        <EmptyState icon={<Activity className="size-8" strokeWidth={2.5} aria-hidden="true" />} title="Nothing yet">
          When anyone adds, edits or settles up in your groups, it shows here.
        </EmptyState>
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Activity" />
      <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-2 max-sm:*:grow">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'min-h-11 shrink-0 rounded-full border-2 border-border px-3.5 text-sm font-bold whitespace-nowrap',
              filter === f.id ? 'bg-main shadow-sm' : 'bg-secondary-background',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {data && shown.length === 0 && <p className="panel p-6 text-center text-muted">Nothing of this kind yet.</p>}

      {days.map(([label, rows]) => (
        <section key={label} aria-label={label} className="flex flex-col gap-2">
          <h2 className="px-1 text-xl">{label}</h2>
          <ul className="panel flex flex-col divide-y-2 divide-dashed divide-border overflow-hidden">
            {rows.map((r) => (
              <ActivityRow key={r.a.id} r={r} you={r.a.actorId === user?.id} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ActivityRow({ r, you }: { r: Row; you: boolean }) {
  const { a, group, actor } = r;
  const t = typeOf(a.type);
  const href =
    a.type.startsWith('expense') && a.type !== 'expense_deleted' && a.refId ? `/groups/${group.id}/expenses/${a.refId}` : `/groups/${group.id}`;
  const who = you ? 'You' : (actor?.displayName ?? 'Someone');
  return (
    <li>
      <Link to={href} className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-background sm:gap-4 sm:px-5">
        <span className="relative mt-0.5 shrink-0">
          <span className={cn('grid size-11 place-items-center rounded-base border-2 border-border', t.bg)} aria-hidden="true">
            <t.Icon className="size-5" strokeWidth={2.5} />
          </span>
          <PersonDot name={actor?.displayName ?? '?'} index={Math.max(r.memberIndex, 0)} size="sm" className="absolute -right-2 -bottom-2 size-6 text-[0.6rem]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words">
            {/* A payment already names both people ("Rohan paid Aditi ₹500"); everything else gets "You …" in front. */}
            {a.type === 'settlement' ? (
              <b className="font-heading font-bold">{a.summary}</b>
            ) : (
              <>
                <b className="font-heading font-bold">{who}</b> {verbPhrase(a)}
              </>
            )}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="min-w-0 truncate">
              {group.emoji} {group.name}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {timeAgo(a.createdAt)}
              {a.type === 'settlement' && `, noted by ${you ? 'you' : who}`}
            </span>
            {r.count > 1 && (
              <span className="rounded-full border-2 border-border bg-secondary-background px-2 text-xs font-bold text-foreground">
                {r.count} {t.noun}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
