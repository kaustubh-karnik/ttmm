import { billBreakdownText, billItemsFromRows, computeItemized, formatMoney, lineAmount, type BreakdownLine } from '@ttmm/domain';
import { MessageCircle, Pencil, Send, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { Stub } from '@/components/Stub';
import { CategoryTile, EmptyState, PendingMark, PersonDot } from '@/components/kit';
import { categoryOf, guessCategory } from '@/lib/categories';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { db } from '@/data/db';
import { deleteExpense, payersOf, titleOf, usePendingIds, type GroupModel } from '@/data/group';
import type { ExpenseLocal } from '@/data/db';
import { useLiveQuery } from '@/data/hooks';
import { newId, remove, save } from '@/data/repo';
import { formatDate, timeAgo } from '@/lib/dates';
import { PhotoThumb, PhotoViewer } from '@/components/BillPhotos';
import type { ExpensePhotoLocal } from '@/data/db';
import { useExpensePhotos } from '@/data/photos';
import { openWhatsApp, shareContext } from '@/lib/share';
import { cn } from '@/lib/utils';
import { useGroupModel } from './GroupLayout';

const SPLIT_LABEL = {
  equal: 'Split equally',
  exact: 'Exact amounts',
  percent: 'By percent',
  shares: 'By shares',
  adjustment: 'Equal, with adjustments',
} as const;

export function ExpenseDetail() {
  const m = useGroupModel();
  const { expenseId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const pending = usePendingIds();
  const [confirm, setConfirm] = useState(false);
  const e = m.expenses.find((x) => x.id === expenseId);
  const photos = useExpensePhotos(e?.id);
  const [viewing, setViewing] = useState<ExpensePhotoLocal | null>(null);
  const rows = useLiveQuery(
    async () =>
      e?.mode === 'itemized'
        ? {
            items: await db.expense_items.where('expenseId').equals(e.id).toArray(),
            splits: await db.expense_item_splits.where('expenseId').equals(e.id).toArray(),
          }
        : null,
    [e?.id, e?.mode, e?.updatedAt],
  );
  const bill = useMemo(() => {
    if (!e || !rows) return null;
    const items = billItemsFromRows(rows.items, rows.splits);
    try {
      return { items, result: computeItemized(e, items) };
    } catch {
      return { items, result: null };
    }
  }, [e, rows]);

  if (!e) {
    return (
      <EmptyState
        icon="🔍"
        title="Expense not found"
        action={
          <Link to={`/groups/${m.group.id}`} className={buttonVariants({ variant: 'neutral' })}>
            Back to {m.group.name}
          </Link>
        }
      >
        It may have been deleted.
      </EmptyState>
    );
  }

  const shares = (m.sharesByExpense.get(e.id) ?? [])
    .slice()
    .sort((a, b) => m.members.findIndex((x) => x.id === a.memberId) - m.members.findIndex((x) => x.id === b.memberId));
  const payers = payersOf(e);
  const idx = (id: string) => m.members.findIndex((x) => x.id === id);
  const creator = m.members.find((x) => x.userId === e.createdBy);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <Stub tone="white" aria-labelledby="bill-title">
          <div className="bg-main p-5">
            <div className="flex items-start gap-3">
              <CategoryTile category={e.category} description={e.description} />
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {formatDate(e.date)} · {categoryOf(!e.category || e.category === 'general' ? guessCategory(e.description) : e.category).label}
                </p>
                <h2 id="bill-title" className="text-2xl break-words">
                  {titleOf(e, m.group)}
                </h2>
              </div>
            </div>
            <Amount minor={e.amountMinor} className="mt-1 block text-5xl" />
            {pending.has(e.id) && <PendingMark className="mt-2" />}
          </div>
          <div className="p-5">
            <p className="text-sm font-semibold text-muted">Paid by</p>
            <ul className="mt-2 flex flex-col gap-2">
              {payers.map((id) => (
                <li key={id} className="flex items-center gap-2">
                  <PersonDot name={m.memberById.get(id)?.displayName ?? '?'} index={idx(id)} size="sm" />
                  <span className="flex-1 font-semibold">{m.name(id)}</span>
                  <Amount minor={e.paidBy[id]!} />
                </li>
              ))}
            </ul>
          </div>
          {bill && (
            <>
              <div className="perforation mx-5" />
              <div className="p-5">
                <p className="text-sm font-semibold text-muted">On the bill</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {bill.items.map((it) => {
                    const ids = (
                      it.rule.type === 'equal' ? it.rule.memberIds : Object.keys(it.rule.type === 'exact' ? it.rule.amounts : it.rule.shares)
                    ).sort((x, y) => idx(x) - idx(y));
                    return (
                      <li key={it.id} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {it.name}
                            {it.qty !== 1 && <span className="font-normal text-muted"> ×{it.qty}</span>}
                          </span>
                        </span>
                        <span className="flex shrink-0" aria-label={`Shared by ${ids.map((id) => m.name(id)).join(', ')}`}>
                          {ids.map((id, i) => (
                            <PersonDot
                              key={id}
                              name={m.memberById.get(id)?.displayName ?? '?'}
                              index={idx(id)}
                              size="sm"
                              className={i > 0 ? '-ml-2' : ''}
                            />
                          ))}
                        </span>
                        <Amount minor={lineAmount(it)} className="w-20 shrink-0 text-right" />
                      </li>
                    );
                  })}
                  {(
                    [
                      ['Rest of the bill', e.restMinor],
                      ['Tax & charges', e.chargesMinor],
                      ['Tip', e.tipMinor],
                      ['Discount', -e.discountMinor],
                    ] as const
                  )
                    .filter(([, v]) => v)
                    .map(([label, v]) => (
                      <li key={label} className="flex items-center gap-2 text-muted">
                        <span className="flex-1">{label}</span>
                        <span className="amount w-20 text-right">
                          {v < 0 ? '−' : ''}
                          {formatMoney(Math.abs(v))}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            </>
          )}
          <div className="perforation mx-5" />
          <div className="p-5">
            <p className="text-sm font-semibold text-muted">{e.mode === 'itemized' ? 'Split item by item' : SPLIT_LABEL[e.splitType ?? 'equal']}</p>
            <ul className="mt-2 flex flex-col gap-2">
              {shares
                .filter((s) => s.owedMinor > 0)
                .map((s) => (
                  <li key={s.memberId} className="flex flex-col">
                    <span className="flex items-center gap-2">
                      <PersonDot name={m.memberById.get(s.memberId)?.displayName ?? '?'} index={idx(s.memberId)} size="sm" />
                      <span className="min-w-0 flex-1">
                        {m.name(s.memberId)} {s.memberId === m.me?.id ? 'owe' : 'owes'}
                        <span className="ml-1.5 text-xs text-muted">{Math.round((s.owedMinor / e.amountMinor) * 100)}%</span>
                      </span>
                      <Amount minor={s.owedMinor} />
                    </span>
                    {bill?.result?.breakdown.get(s.memberId) && (
                      <span className="mt-0.5 ml-9 text-xs leading-relaxed text-muted">
                        {bill.result.breakdown.get(s.memberId)!.map((l, i) => (
                          <span key={i}>
                            {i > 0 && (l.amountMinor < 0 ? ' − ' : ' + ')}
                            {l.label} {formatMoney(Math.abs(l.amountMinor))}
                          </span>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
            </ul>
            {e.notes && <p className="mt-4 rounded-base border-2 border-dashed border-border p-3 text-sm whitespace-pre-wrap">{e.notes}</p>}
          </div>
        </Stub>
        <p className="px-1 text-sm text-muted">
          Added by {creator ? m.name(creator.id) : 'someone'}
          {e.createdAt && ` ${timeAgo(e.createdAt)}`}
          {e.updatedAt && e.updatedAt !== e.createdAt && ` · edited ${timeAgo(e.updatedAt)}`}
        </p>
      </div>

      <div className="flex flex-col gap-6">
        {m.me && <YourShare m={m} e={e} />}
        {m.me && (
          <div className="flex flex-wrap gap-2 max-sm:*:grow" aria-label="Actions">
            <Link to="edit" className={buttonVariants({ variant: 'neutral' })}>
              <Pencil aria-hidden="true" /> Edit
            </Link>
            <Button
              variant="neutral"
              onClick={() => {
                // Itemized bills explain each share; simple ones just list them.
                const lines = new Map<string, BreakdownLine[]>(
                  shares
                    .filter((s) => s.owedMinor > 0)
                    .map((s) => [
                      s.memberId,
                      bill?.result?.breakdown.get(s.memberId) ?? [
                        {
                          kind: 'rest',
                          label: 'Share',
                          amountMinor: s.owedMinor,
                        },
                      ],
                    ]),
                );
                openWhatsApp(
                  billBreakdownText(
                    shareContext(m),
                    titleOf(e, m.group),
                    e.amountMinor,
                    Object.keys(e.paidBy).filter((id) => (e.paidBy[id] ?? 0) > 0),
                    lines,
                  ),
                );
              }}
            >
              <MessageCircle aria-hidden="true" /> Share on WhatsApp
            </Button>
            <Button variant="ghost" className="sm:ml-auto" onClick={() => setConfirm(true)}>
              <Trash2 aria-hidden="true" /> Delete
            </Button>
          </div>
        )}
        {photos.length > 0 && (
          <section className="panel p-5" aria-labelledby="photos-title">
            <h2 id="photos-title" className="text-base">
              Photos of the bill
            </h2>
            <ul className="mt-3 flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <li key={p.id}>
                  <PhotoThumb photo={p} label={`Bill photo ${i + 1}`} onOpen={() => setViewing(p)} pending={p.version === 0} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {viewing && (
          <PhotoViewer
            photo={viewing}
            label={`${titleOf(e, m.group)}: photo ${photos.findIndex((p) => p.id === viewing.id) + 1}`}
            onClose={() => setViewing(null)}
          />
        )}
        <Comments groupId={m.group.id} expenseId={e.id} nameOf={(userId) => m.members.find((x) => x.userId === userId)} index={idx} meId={user?.id} />
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">Delete “{titleOf(e, m.group)}”?</DialogTitle>
            <DialogDescription>Everyone’s balances will change back. Everyone in the group will see that you deleted it.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3">
            <Button variant="neutral" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!user) return;
                await deleteExpense(m, e, user.id);
                navigate(`/groups/${m.group.id}`, { replace: true });
              }}
            >
              Delete expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Comments({
  groupId,
  expenseId,
  nameOf,
  index,
  meId,
}: {
  groupId: string;
  expenseId: string;
  nameOf: (userId: string) => { id: string; displayName: string } | undefined;
  index: (memberId: string) => number;
  meId: string | undefined;
}) {
  const comments = useLiveQuery(
    async () =>
      (await db.comments.where('expenseId').equals(expenseId).toArray())
        .filter((c) => !c.deleted)
        .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')),
    [expenseId],
    [],
  );
  const [text, setText] = useState('');

  const send = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!text.trim() || !meId) return;
    await save('comments', {
      id: newId(),
      groupId,
      expenseId,
      userId: meId,
      text: text.trim(),
    });
    setText('');
  };

  return (
    <section className="panel flex flex-col p-5 sm:p-6" aria-labelledby="comments-title">
      <h2 id="comments-title" className="text-xl">
        Comments
      </h2>
      {comments.length === 0 ? (
        <p className="mt-2 text-muted">No comments yet. Ask about the bill, or say who forgot their wallet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {comments.map((c) => {
            const who = nameOf(c.userId);
            const mine = c.userId === meId;
            return (
              <li key={c.id} className="flex gap-3">
                <PersonDot name={who?.displayName ?? '?'} index={who ? index(who.id) : 0} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <b className="font-heading">{mine ? 'You' : (who?.displayName ?? 'Someone')}</b>{' '}
                    <span className="text-muted">{timeAgo(c.createdAt)}</span>
                  </p>
                  <p className="break-words whitespace-pre-wrap">{c.text}</p>
                </div>
                {mine && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete comment"
                    onClick={() => remove('comments', { id: c.id, groupId: c.groupId })}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={send} className="mt-5 flex items-end gap-2">
        <label htmlFor="comment" className="sr-only">
          Write a comment
        </label>
        <Textarea
          id="comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(e);
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder="Write a comment"
          className="min-h-12 flex-1"
        />
        <Button type="submit" size="icon" className="size-12" aria-label="Send comment" disabled={!text.trim()}>
          <Send aria-hidden="true" />
        </Button>
      </form>
    </section>
  );
}

/** What this bill means for you: paid minus your share. */
function YourShare({ m, e }: { m: GroupModel; e: ExpenseLocal }) {
  const me = m.me!.id;
  const paid = e.paidBy[me] ?? 0;
  const share = m.sharesByExpense.get(e.id)?.find((s) => s.memberId === me)?.owedMinor ?? 0;
  const diff = paid - share;
  const otherPayers = payersOf(e)
    .filter((id) => id !== me)
    .map(m.name);
  if (!paid && !share)
    return (
      <section className="panel bg-settled p-5" aria-label="Your share">
        <p className="font-heading text-xl font-bold">You’re not in this one</p>
        <p className="text-sm">It doesn’t change what you owe or get back.</p>
      </section>
    );
  return (
    <section className={cn('panel p-5', diff > 0 ? 'bg-owed' : diff < 0 ? 'bg-owe' : 'bg-settled')} aria-label="Your share">
      <p className="font-semibold">{diff > 0 ? 'You get back from this bill' : diff < 0 ? 'You owe for this bill' : 'This bill evens out for you'}</p>
      <Amount minor={Math.abs(diff)} className="block text-4xl" />
      <p className="mt-1 text-sm">
        {paid > 0 ? (
          <>
            You paid <b>{formatMoney(paid)}</b>
            {share > 0 ? (
              <>
                {' '}
                and your share is <b>{formatMoney(share)}</b>.
              </>
            ) : (
              <> and have no share of it.</>
            )}
          </>
        ) : (
          <>
            Your share is <b>{formatMoney(share)}</b>
            {otherPayers.length ? `, paid by ${otherPayers.join(' and ')}.` : '.'}
          </>
        )}
      </p>
    </section>
  );
}
