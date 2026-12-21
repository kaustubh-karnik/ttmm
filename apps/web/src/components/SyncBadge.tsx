import { AlertTriangle, Check, CloudUpload, RefreshCw, WifiOff } from 'lucide-react';
import { Link } from 'react-router';
import { usePendingCount, useSyncStatus } from '@/data/hooks';
import { cn } from '@/lib/utils';

/** Plain-language sync state, with an icon (never colour alone). Links to Sync details. */
export function useSyncSummary() {
  const status = useSyncStatus();
  const pending = usePendingCount();
  const waiting = `${pending} change${pending === 1 ? '' : 's'} waiting`;
  if (status.state === 'offline')
    return { label: pending ? waiting : 'Offline', tone: 'bg-info', Icon: WifiOff, spin: false, status, pending };
  if (status.state === 'error') return { label: 'Sync problem', tone: 'bg-owe', Icon: AlertTriangle, spin: false, status, pending };
  if (status.state === 'syncing') return { label: 'Syncing', tone: 'bg-secondary-background', Icon: RefreshCw, spin: true, status, pending };
  if (pending) return { label: 'Saving', tone: 'bg-secondary-background', Icon: CloudUpload, spin: false, status, pending };
  return { label: 'Up to date', tone: 'bg-owed', Icon: Check, spin: false, status, pending };
}

export function SyncBadge({ className, compact = false }: { className?: string; compact?: boolean }) {
  const s = useSyncSummary();
  return (
    <Link
      to="/sync"
      aria-label={`Sync: ${s.label}. Open sync details`}
      className={cn('tap inline-flex items-center justify-center rounded-full', className)}
    >
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border-2 border-border px-2.5 py-1 text-xs font-bold whitespace-nowrap',
          s.tone,
        )}
      >
        <s.Icon className={cn('size-3.5 shrink-0', s.spin && 'motion-safe:animate-spin')} strokeWidth={3} aria-hidden="true" />
        {!compact && s.label}
      </span>
    </Link>
  );
}
