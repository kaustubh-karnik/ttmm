import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Stub } from '@/components/Stub';
import { EmptyState, PersonDot } from '@/components/kit';
import { Button, buttonVariants } from '@/components/ui/button';
import { syncEngine } from '@/data/sync';
import { api, ApiError, apiPost, NetworkError } from '@/lib/api';
import { formatDateRange } from '@/lib/dates';
import { cn } from '@/lib/utils';

interface Invite {
  group: { id: string; name: string; emoji: string; type: string; startDate: string | null; endDate: string | null };
  members: { id: string; displayName: string; placeholder: boolean }[];
  alreadyMember: boolean;
}

/** /join/:code — see the group, say which placeholder is you (if any), and join. */
export function JoinPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Invite>(`/api/groups/invite/${encodeURIComponent(code)}`)
      .then(setInvite)
      .catch((e) => setError(e instanceof NetworkError ? 'You’re offline. Joining a group needs the internet.' : e instanceof ApiError ? e.message : 'Couldn’t open this invite.'));
  }, [code]);

  const open = async (groupId: string) => {
    await syncEngine.syncNow();
    navigate(`/groups/${groupId}`, { replace: true });
  };

  const join = async () => {
    if (!invite) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiPost<{ groupId: string }>(`/api/groups/join/${encodeURIComponent(code)}`, { claimMemberId: claim });
      await open(r.groupId);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof NetworkError ? 'You’re offline. Try again when you’re connected.' : 'Couldn’t join. Try again.');
      setBusy(false);
    }
  };

  if (error && !invite)
    return (
      <EmptyState
        icon="🔗"
        title="Can’t open this invite"
        action={
          <Link to="/" className={buttonVariants({ variant: 'neutral' })}>
            Go home
          </Link>
        }
      >
        {error}
      </EmptyState>
    );
  if (!invite) return <div className="min-h-60" aria-busy="true" />;

  const g = invite.group;
  const placeholders = invite.members.filter((x) => x.placeholder);
  const dates = g.type === 'trip' ? formatDateRange(g.startDate, g.endDate) : null;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
      <Stub tone="main" aria-labelledby="join-title">
        <div className="p-6">
          <p className="font-semibold">You’re invited to</p>
          <h1 id="join-title" className="mt-1 flex items-center gap-3 text-4xl break-words">
            <span aria-hidden="true">{g.emoji}</span> {g.name}
          </h1>
          {dates && <p className="mt-1 font-semibold">{dates}</p>}
        </div>
        <div className="perforation mx-6" />
        <div className="flex flex-wrap gap-2 p-6 max-sm:*:grow">
          {invite.members.map((x, i) => (
            <span key={x.id} className="inline-flex items-center gap-2 rounded-full border-2 border-border bg-secondary-background py-1 pr-3 pl-1 text-sm font-semibold">
              <PersonDot name={x.displayName} index={i} size="sm" />
              {x.displayName}
            </span>
          ))}
        </div>
      </Stub>

      {invite.alreadyMember ? (
        <Button size="lg" onClick={() => open(g.id)}>
          You’re in. Open the group
        </Button>
      ) : (
        <section className="panel flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="who-title">
          {placeholders.length > 0 && (
            <>
              <h2 id="who-title" className="text-xl">
                Are you one of these people?
              </h2>
              <p className="-mt-2 text-sm text-muted">Pick your name to take over the expenses already added for you.</p>
              <div role="radiogroup" aria-labelledby="who-title" className="flex flex-col gap-2">
                {[...placeholders, { id: '', displayName: 'I’m not on the list', placeholder: true }].map((x) => {
                  const value = x.id || null;
                  return (
                    <button
                      key={x.id || 'none'}
                      type="button"
                      role="radio"
                      aria-checked={claim === value}
                      onClick={() => setClaim(value)}
                      className={cn(
                        'flex min-h-12 items-center gap-3 rounded-base border-2 border-border px-3 text-left font-semibold',
                        claim === value ? 'bg-accent shadow-sm' : 'bg-secondary-background',
                      )}
                    >
                      <span className={cn('size-5 rounded-full border-2 border-border', claim === value && 'bg-foreground shadow-[inset_0_0_0_3px_white]')} aria-hidden="true" />
                      {x.displayName}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="font-semibold text-[#B42318]">
              {error}
            </p>
          )}
          <Button size="lg" onClick={join} disabled={busy}>
            {claim ? `Join as ${placeholders.find((p) => p.id === claim)?.displayName}` : 'Join group'}
          </Button>
        </section>
      )}
    </div>
  );
}
