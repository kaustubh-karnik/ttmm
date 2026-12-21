import { toDecimalString } from '@ttmm/domain';
import { Download, LogOut, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { payersOf, titleOf, type GroupModel } from '@/data/group';
import { remove } from '@/data/repo';
import { categoryOf, guessCategory } from '@/lib/categories';
import { formatDate } from '@/lib/dates';
import { GroupForm } from './GroupForm';
import { useGroupModel } from './GroupLayout';

/** Every expense and payment as a spreadsheet (opens in Excel, Sheets or Numbers). */
function exportCsv(m: GroupModel) {
  const cell = (v: string | number) => {
    const s = String(v);
    // Quote when needed; a leading = + - @ would run as a formula in a spreadsheet, so prefix it.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  // Real names, not "You": the file may be sent to others.
  const name = (id: string) => m.memberById.get(id)?.displayName ?? m.name(id);
  const rows: (string | number)[][] = [['Date', 'What', 'Category', 'Amount (INR)', 'Paid by', 'Shared by', `${m.me?.displayName ?? 'Your'}'s share (INR)`]];
  for (const e of [...m.expenses].sort((a, b) => a.date.localeCompare(b.date))) {
    const mine = m.me ? m.sharesByExpense.get(e.id)?.find((s) => s.memberId === m.me!.id) : undefined;
    rows.push([
      e.date,
      titleOf(e, m.group),
      categoryOf(e.category === 'general' ? guessCategory(e.description) : e.category).label,
      toDecimalString(e.amountMinor),
      payersOf(e).map(name).join(' + '),
      e.participantMemberIds.map(name).join(', '),
      toDecimalString(mine?.owedMinor ?? 0),
    ]);
  }
  for (const s of [...m.settlements].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([s.date, `Payment: ${name(s.fromMemberId)} paid ${name(s.toMemberId)}`, 'Payment', toDecimalString(s.amountMinor), name(s.fromMemberId), name(s.toMemberId), '']);
  }
  // BOM so Excel reads ₹ and names in Indian scripts correctly.
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${m.group.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'group'} - TTMM.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function GroupSettings() {
  const m = useGroupModel();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null);
  const isCreator = m.group.createdBy === user?.id;
  const myNet = m.me ? (m.net.get(m.me.id) ?? 0) : 0;
  const creator = m.members.find((x) => x.userId === m.group.createdBy);
  const people = m.members.filter((x) => x.status !== 'left').length;

  const doDelete = async () => {
    await remove('groups', { id: m.group.id, groupId: m.group.id });
    navigate('/groups', { replace: true });
  };
  const doLeave = async () => {
    if (!m.me) return;
    await remove('group_members', { id: m.me.id, groupId: m.group.id });
    navigate('/groups', { replace: true });
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <GroupForm existing={m} />

      <aside className="flex flex-col gap-6">
        <section className="panel p-5" aria-labelledby="about-title">
          <h2 id="about-title" className="text-xl">
            About this group
          </h2>
          <dl className="mt-3 flex flex-col divide-y-2 divide-dashed divide-border text-sm">
            {[
              ['Started by', isCreator ? 'You' : (creator?.displayName ?? 'Someone')],
              ['Created', m.group.createdAt ? formatDate(m.group.createdAt.slice(0, 10), { weekday: false }) : '–'],
              ['People', String(people)],
              ['Expenses', String(m.expenses.length)],
              ['Spent in total', <Amount key="t" minor={m.totalSpentMinor} />],
            ].map(([k, v]) => (
              <div key={k as string} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <Button variant="neutral" className="mt-3 w-full" onClick={() => exportCsv(m)} disabled={!m.expenses.length && !m.settlements.length}>
            <Download aria-hidden="true" /> Download as spreadsheet
          </Button>
        </section>

        <section className="panel border-[#B42318] p-5" aria-labelledby="danger-title">
          <h2 id="danger-title" className="text-xl">
            {isCreator ? 'Delete group' : 'Leave group'}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {isCreator
              ? 'Removes the group and all its expenses for everyone. This can’t be undone.'
              : myNet !== 0
                ? 'Settle up first: you can leave once your balance in this group is zero.'
                : 'You’ll stop seeing this group. Someone can invite you back.'}
          </p>
          <Button className="mt-4 max-sm:w-full" variant="danger" disabled={!isCreator && myNet !== 0} onClick={() => setConfirm(isCreator ? 'delete' : 'leave')}>
            {isCreator ? <Trash2 aria-hidden="true" /> : <LogOut aria-hidden="true" />}
            {isCreator ? 'Delete group' : 'Leave group'}
          </Button>
        </section>
      </aside>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">{confirm === 'delete' ? `Delete “${m.group.name}”?` : `Leave “${m.group.name}”?`}</DialogTitle>
            <DialogDescription>
              {confirm === 'delete'
                ? `All ${m.expenses.length} expenses and payments go too, for everyone in the group. Download the spreadsheet first if you want a copy.`
                : 'You won’t see its expenses any more.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3">
            <Button variant="neutral" onClick={() => setConfirm(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={confirm === 'delete' ? doDelete : doLeave}>
              {confirm === 'delete' ? 'Delete group' : 'Leave group'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
