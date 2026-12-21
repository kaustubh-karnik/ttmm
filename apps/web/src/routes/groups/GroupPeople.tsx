import { isValidUpiId, whatsappUrl } from '@ttmm/domain';
import { Check, Copy, MessageCircle, Pencil, Share2, Trash2, UserPlus } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { BalanceChip } from '@/components/Money';
import { PersonDot } from '@/components/kit';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addPlaceholder, logActivity, setMemberUpi, type GroupModel } from '@/data/group';
import { remove } from '@/data/repo';
import { cn } from '@/lib/utils';
import { useGroupModel } from './GroupLayout';

export function inviteLink(code: string) {
  return `${location.origin}/join/${code}`;
}

export function GroupPeople() {
  const m = useGroupModel();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);
  const code = m.group.inviteCode;
  const link = code ? inviteLink(code) : null;
  const message = link ? `Join “${m.group.name}” on TTMM to split expenses: ${link}` : '';

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || !user) return;
    await addPlaceholder(m.group.id, n);
    await logActivity(m.group.id, user.id, 'member_added', `Added ${n}`);
    setName('');
  };

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const share = async () => {
    if (!link) return;
    if (navigator.share) await navigator.share({ title: m.group.name, text: message, url: link }).catch(() => undefined);
    else open(whatsappUrl(message), '_blank', 'noopener');
  };

  const joined = m.members.filter((p) => p.status !== 'left' && p.userId).length;
  const current = m.members.filter((p) => p.status !== 'left').length;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      {/* On phones the invite comes first: the header's Invite button brings you here. */}
      <InviteCard link={link} message={message} groupName={m.group.name} copied={copied} onCopy={copy} onShare={share} />

      <section className="panel p-5 sm:p-6 lg:order-first" aria-labelledby="people-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="people-title" className="text-xl">
            People
          </h2>
          <span className="text-sm text-muted">
            {joined} of {current} joined
          </span>
        </div>
        <ul className="mt-3 flex flex-col divide-y-2 divide-dashed divide-border">
          {m.members.map((p, i) => (
            <PersonRow key={p.id} m={m} memberId={p.id} index={i} link={link} />
          ))}
        </ul>
        <form onSubmit={add} className="mt-4 flex flex-col gap-2 border-t-2 border-border pt-5">
          <label htmlFor="add-person" className="font-heading font-bold">
            Add someone by name
          </label>
          <div className="flex gap-2">
            <Input id="add-person" value={name} onChange={(e) => setName(e.target.value)} placeholder="Friend’s name" maxLength={60} autoComplete="off" />
            <Button type="submit" variant="neutral" disabled={!name.trim()}>
              <UserPlus aria-hidden="true" /> Add
            </Button>
          </div>
          <p className="text-sm text-muted">They can be in splits straight away, and take their place when they join with the link.</p>
        </form>
      </section>
    </div>
  );
}

/** The invite: a QR code to scan in person, the link, and ways to send it. */
function InviteCard({
  link,
  message,
  groupName,
  copied,
  onCopy,
  onShare,
}: {
  link: string | null;
  message: string;
  groupName: string;
  copied: boolean;
  onCopy: () => void;
  onShare: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!link) return;
    let live = true;
    QRCode.toDataURL(link, { margin: 1, width: 400, errorCorrectionLevel: 'M' }).then(
      (u) => live && setQr(u),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [link]);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;

  return (
    <section className="panel bg-main p-5 sm:p-6" aria-labelledby="invite-title">
      <h2 id="invite-title" className="text-xl">
        Invite friends
      </h2>
      {link ? (
        <>
          <p className="mt-1">Anyone with this link can join “{groupName}” and see its expenses.</p>
          <div className="mt-4 flex items-center gap-4">
            <div className="grid size-28 shrink-0 place-items-center rounded-base border-2 border-border bg-white p-1.5">
              {qr ? <img src={qr} alt="QR code of the invite link" className="size-full" /> : null}
            </div>
            <p className="text-sm">Together? Let them scan this with their phone camera.</p>
          </div>
          <p className="mt-4 truncate rounded-base border-2 border-border bg-secondary-background px-3 py-2.5 font-mono text-sm" title={link}>
            {link.replace(/^https?:\/\//, '')}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'neutral' }), 'bg-owed')}>
              <MessageCircle aria-hidden="true" /> WhatsApp
            </a>
            <Button variant="neutral" onClick={onCopy} aria-live="polite">
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
            </Button>
            {canShare && (
              <Button variant="neutral" className="col-span-2" onClick={onShare}>
                <Share2 aria-hidden="true" /> More ways to share
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-2">The invite link appears once this group has synced. Connect to the internet and it’ll show up here.</p>
      )}
    </section>
  );
}

function PersonRow({ m, memberId, index, link }: { m: GroupModel; memberId: string; index: number; link: string | null }) {
  const { user } = useAuth();
  const p = m.memberById.get(memberId)!;
  const n = m.net.get(p.id) ?? 0;
  const isMe = p.id === m.me?.id;
  const used =
    m.expenses.some((e) => e.participantMemberIds.includes(p.id) || (e.paidBy[p.id] ?? 0) > 0) ||
    m.settlements.some((s) => s.fromMemberId === p.id || s.toMemberId === p.id);
  const [editingUpi, setEditingUpi] = useState(false);
  const [upi, setUpi] = useState(p.upiId ?? '');
  const [upiError, setUpiError] = useState<string | null>(null);
  const saveUpi = async (e: FormEvent) => {
    e.preventDefault();
    if (upi.trim() && !isValidUpiId(upi)) return setUpiError('That doesn’t look like a UPI ID (name@bank)');
    await setMemberUpi(p, upi);
    setEditingUpi(false);
  };

  const removePerson = async () => {
    if (!user) return;
    await remove('group_members', { id: p.id, groupId: p.groupId });
    await logActivity(m.group.id, user.id, 'member_removed', `Removed ${p.displayName}`);
  };

  const notJoined = !p.userId && p.status !== 'left';
  const personalInvite = link ? `Hi ${p.displayName}, join “${m.group.name}” on TTMM so we can split expenses: ${link}` : null;
  const badge = isMe ? 'You' : p.status === 'left' ? 'Left' : p.userId ? 'Joined' : 'Not joined yet';

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3.5">
      <PersonDot name={p.displayName} index={index} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate font-heading text-lg font-bold">{p.displayName}</span>
          <span
            className={cn(
              'rounded-full border-2 px-2 text-xs font-bold',
              isMe ? 'border-border bg-accent' : p.userId ? 'border-border bg-owed' : 'border-dashed border-muted text-muted',
            )}
          >
            {badge}
          </span>
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
          {p.upiId ? <span className="break-all">UPI {p.upiId}</span> : <span>No UPI ID</span>}
          {notJoined && !editingUpi && (
            <button type="button" onClick={() => setEditingUpi(true)} className="relative inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']">
              <Pencil className="size-3" aria-hidden="true" />
              {p.upiId ? 'Change' : 'Add'}
              <span className="sr-only"> UPI ID for {p.displayName}</span>
            </button>
          )}
          {isMe && !p.upiId && (
            <Link to="/me" className="relative font-semibold text-foreground underline underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']">
              Add yours
            </Link>
          )}
        </span>
      </span>
      {n !== 0 && <BalanceChip netMinor={n} size="sm" labelOverride={n > 0 ? 'gets back' : 'owes'} className="shrink-0" />}
      {notJoined && (personalInvite || !used) ? (
        <span className="flex w-full gap-2 pl-13">
          {personalInvite && (
            <a href={whatsappUrl(personalInvite)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'neutral', size: 'sm' })}>
              <MessageCircle aria-hidden="true" /> Invite {p.displayName.split(' ')[0]}
            </a>
          )}
          {!used && (
            <Button variant="ghost" size="sm" onClick={removePerson} aria-label={`Remove ${p.displayName}`}>
              <Trash2 aria-hidden="true" /> Remove
            </Button>
          )}
        </span>
      ) : null}
      {editingUpi && (
        <form onSubmit={saveUpi} className="flex w-full flex-col gap-1 pl-13">
          <label htmlFor={`upi-${p.id}`} className="text-sm font-semibold">
            {p.displayName}’s UPI ID
          </label>
          <div className="flex gap-2">
            <Input
              id={`upi-${p.id}`}
              value={upi}
              onChange={(e) => {
                setUpi(e.target.value);
                setUpiError(null);
              }}
              placeholder="name@bank"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
            />
            <Button type="submit" variant="neutral">
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditingUpi(false)}>
              Cancel
            </Button>
          </div>
          {upiError && (
            <p role="alert" className="text-sm font-semibold text-[#B42318]">
              {upiError}
            </p>
          )}
        </form>
      )}
    </li>
  );
}
