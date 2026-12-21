import { isValidUpiId, normalizeUpiId } from '@ttmm/domain';
import { AlertTriangle, Check, ChevronRight, Copy, Download, LogOut, QrCode, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Amount } from '@/components/Money';
import { useSyncSummary } from '@/components/SyncBadge';
import { db } from '@/data/db';
import { useLiveQuery } from '@/data/hooks';
import { isInstalled, isIos, promptInstall, useCanInstall } from '@/lib/install';
import { copyText } from '@/lib/share';
import { useAuth } from '@/auth/AuthProvider';
import { UserAvatar } from '@/components/UserAvatar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePendingCount } from '@/data/hooks';
import { ApiError, NetworkError } from '@/lib/api';

const message = (e: unknown) =>
  e instanceof NetworkError ? 'You’re offline. Connect to save profile changes.' : e instanceof ApiError ? e.message : 'Something went wrong. Try again.';

export function MePage() {
  const { user, updateProfile, signOut, deleteAccount } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [upi, setUpi] = useState(user?.upiId ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const pending = usePendingCount();

  if (!user) return null;
  const upiInvalid = upi.trim() !== '' && !isValidUpiId(upi);
  const dirty = name.trim() !== user.name || (upi.trim() || null) !== user.upiId;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (upiInvalid || !name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const u = await updateProfile({ name: name.trim(), upiId: upi.trim() || null });
      setName(u.name);
      setUpi(u.upiId ?? '');
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
    } catch (err) {
      setError(message(err));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <header className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <UserAvatar name={user.name} url={user.avatarUrl} size="lg" className="shadow-shadow" />
          <div className="min-w-0">
            <h1 className="text-3xl break-words sm:text-4xl">{user.name}</h1>
            <p className="break-all text-muted">{user.email}</p>
          </div>
        </div>
        <Stats userId={user.id} />
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex flex-col gap-6">

      <section className="panel p-5 sm:p-6" aria-labelledby="profile-title">
        <h2 id="profile-title" className="text-2xl">
          Your profile
        </h2>
        <p className="mt-1 text-muted">Friends see this name. Your UPI ID lets them pay you in one tap.</p>

        <form onSubmit={save} className="mt-6 flex flex-col gap-5" noValidate>
          <div className="flex flex-col gap-2">
            <Label htmlFor="me-name">Name</Label>
            <Input id="me-name" value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="me-upi">UPI ID</Label>
            <Input
              id="me-upi"
              value={upi}
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="yourname@okaxis"
              aria-invalid={upiInvalid}
              aria-describedby="me-upi-help"
              onChange={(e) => setUpi(e.target.value)}
            />
            <p id="me-upi-help" className={upiInvalid ? 'text-sm font-semibold' : 'text-sm text-muted'}>
              {upiInvalid
                ? 'A UPI ID looks like name@bank, for example kaustubh@okaxis.'
                : 'Find it in GPay, PhonePe or Paytm, on your profile.'}
            </p>
          </div>
          {error && (
            <Alert variant="warning">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>Profile not saved</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={!dirty || upiInvalid || !name.trim() || saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
            {saved && (
              <span role="status" className="flex items-center gap-1.5 font-semibold">
                <Check className="size-4" strokeWidth={3} aria-hidden="true" /> Saved
              </span>
            )}
          </div>
        </form>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="account-title">
        <h2 id="account-title" className="text-2xl">
          Account
        </h2>
        <div className="mt-5 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">Signed in with Google as {user.email}</p>
            <Button variant="neutral" onClick={() => (pending ? setConfirmSignOut(true) : void signOut())}>
              <LogOut aria-hidden="true" /> Sign out
            </Button>
          </div>
          <div className="perforation" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-[40ch] text-muted">Delete your account and profile. Your friends’ balances stay correct.</p>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden="true" /> Delete account
            </Button>
          </div>
        </div>
      </section>
      </div>

      <aside className="flex flex-col gap-6">
        <PayMeCard upiId={user.upiId} name={user.name} />
        <ThisDevice />
      </aside>
      </div>

      <Dialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {pending} change{pending === 1 ? '' : 's'} haven’t synced yet
            </DialogTitle>
            <DialogDescription>
              Signing out removes TTMM’s data from this device, including changes that haven’t reached the server. Connect to
              the internet and wait for “Up to date” to keep them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3">
            <Button variant="neutral" onClick={() => setConfirmSignOut(false)}>
              Stay signed in
            </Button>
            <Button variant="danger" onClick={() => void signOut()}>
              Sign out and lose them
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">Delete your TTMM account?</DialogTitle>
            <DialogDescription>
              This can’t be undone. Your profile is deleted. In groups you were part of, you’ll show as “Former member” so
              your friends’ balances still add up.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3">
            <Button variant="neutral" onClick={() => setConfirmDelete(false)}>
              Keep my account
            </Button>
            <Button variant="danger" disabled={deleting} onClick={doDelete}>
              {deleting ? 'Deleting…' : 'Delete forever'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A quick picture of you in TTMM: groups, bills you paid, and how much. */
function Stats({ userId }: { userId: string }) {
  const s = useLiveQuery(
    async () => {
      const mine = (await db.group_members.toArray()).filter((m) => m.userId === userId && !m.deleted);
      const groupIds = new Set(
        (await db.groups.toArray()).filter((g) => !g.deleted && mine.some((m) => m.groupId === g.id)).map((g) => g.id),
      );
      const ids = new Set(mine.filter((m) => groupIds.has(m.groupId)).map((m) => m.id));
      let paidCount = 0;
      let paidMinor = 0;
      for (const e of await db.expenses.toArray()) {
        if (e.deleted || !groupIds.has(e.groupId)) continue;
        const mineHere = Object.entries(e.paidBy).filter(([id]) => ids.has(id));
        if (!mineHere.length) continue;
        paidCount++;
        paidMinor += mineHere.reduce((a, [, v]) => a + v, 0);
      }
      return { groups: groupIds.size, paidCount, paidMinor };
    },
    [userId],
  );
  const items: [string, React.ReactNode][] = [
    ['Groups', s?.groups ?? '–'],
    ['Bills you paid', s?.paidCount ?? '–'],
    ['You paid in total', s ? <Amount minor={s.paidMinor} /> : '–'],
  ];
  return (
    <dl className="grid grid-cols-3 divide-x-2 divide-dashed divide-border rounded-panel border-2 border-border bg-secondary-background">
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5 px-3 py-3 sm:px-5">
          <dt className="text-xs font-semibold text-muted sm:text-sm">{label}</dt>
          <dd className="amount text-xl break-words sm:text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Your UPI ID as a QR code friends can scan to pay you any amount, plus copy. */
function PayMeCard({ upiId, name }: { upiId: string | null; name: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!upiId) return;
    let live = true;
    // No amount: the payer's UPI app asks for it.
    const url = `upi://pay?pa=${encodeURIComponent(normalizeUpiId(upiId))}&pn=${encodeURIComponent(name.slice(0, 50))}&cu=INR`;
    QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(
      (u) => live && setQr(u),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [upiId, name]);

  if (!upiId)
    return (
      <section className="panel flex flex-col items-start gap-3 p-5" aria-labelledby="payme-title">
        <span className="grid size-12 place-items-center rounded-base border-2 border-border bg-main" aria-hidden="true">
          <QrCode className="size-6" strokeWidth={2.5} />
        </span>
        <h2 id="payme-title" className="text-xl">
          Get paid by QR
        </h2>
        <p className="text-sm text-muted">Add your UPI ID in your profile and friends can scan a QR code here to pay you.</p>
        <label htmlFor="me-upi" className="cursor-pointer font-semibold underline underline-offset-2">
          Add your UPI ID
        </label>
      </section>
    );

  return (
    <section className="panel flex flex-col items-center gap-3 p-5 text-center" aria-labelledby="payme-title">
      <h2 id="payme-title" className="self-start text-xl">
        Scan to pay me
      </h2>
      <div className="grid aspect-square w-full max-w-60 place-items-center rounded-base border-2 border-border bg-white p-2">
        {qr ? <img src={qr} alt={`UPI QR code for ${upiId}`} className="size-full" /> : <span className="text-sm text-muted">Making QR…</span>}
      </div>
      <p className="font-heading text-lg font-bold break-all">{upiId}</p>
      <p className="text-sm text-muted">Works with any UPI app. They type the amount.</p>
      <Button
        variant="neutral"
        size="sm"
        onClick={async () => {
          if (await copyText(upiId)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }
        }}
        aria-live="polite"
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied ? 'Copied' : 'Copy UPI ID'}
      </Button>
    </section>
  );
}

/** Sync status and installing the app, for this phone or computer. */
function ThisDevice() {
  const sync = useSyncSummary();
  const canInstall = useCanInstall();
  const installed = isInstalled();
  return (
    <section className="panel p-5" aria-labelledby="device-title">
      <h2 id="device-title" className="text-xl">
        This device
      </h2>
      <ul className="mt-2 flex flex-col divide-y-2 divide-dashed divide-border">
        <li>
          <Link to="/sync" className="-mx-2 flex min-h-12 items-center gap-3 rounded-base px-2 py-2 hover:bg-background">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Sync</span>
              <span className="block text-sm text-muted">{sync.label}</span>
            </span>
            <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
          </Link>
        </li>
        <li className="flex flex-col gap-2 py-3">
          <span className="font-semibold">App</span>
          {installed ? (
            <span className="flex items-center gap-1.5 text-sm text-muted">
              <Check className="size-4" strokeWidth={3} aria-hidden="true" /> Installed. Works offline.
            </span>
          ) : canInstall ? (
            <Button size="sm" className="self-start max-sm:w-full" onClick={() => void promptInstall()}>
              <Download aria-hidden="true" /> Install TTMM
            </Button>
          ) : (
            <span className="text-sm text-muted">
              {isIos() ? 'In Safari, tap Share, then “Add to Home Screen”.' : 'In your browser menu, choose “Install” or “Add to Home screen”.'} It works offline
              after that.
            </span>
          )}
        </li>
      </ul>
    </section>
  );
}
