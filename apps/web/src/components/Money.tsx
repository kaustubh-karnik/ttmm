import { formatMoney, spokenMoney, type Minor } from '@ttmm/domain';
import { ArrowDownLeft, ArrowUpRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A money amount: tabular digits, Indian grouping, read out properly by screen readers. */
export function Amount({
  minor,
  currency = 'INR',
  className,
}: {
  minor: Minor;
  currency?: string;
  className?: string;
}) {
  return (
    <span className={cn('amount', className)}>
      <span aria-hidden="true">{formatMoney(minor, currency)}</span>
      <span className="sr-only">{spokenMoney(minor)}</span>
    </span>
  );
}

export type BalanceStatus = 'owed' | 'owe' | 'settled';

export function statusOf(netMinor: Minor): BalanceStatus {
  return netMinor > 0 ? 'owed' : netMinor < 0 ? 'owe' : 'settled';
}

const STYLES: Record<BalanceStatus, { bg: string; label: string; Icon: typeof ArrowUpRight }> = {
  owed: { bg: 'bg-owed', label: 'you get back', Icon: ArrowDownLeft },
  owe: { bg: 'bg-owe', label: 'you owe', Icon: ArrowUpRight },
  settled: { bg: 'bg-settled', label: 'settled up', Icon: Check },
};

/**
 * Status chip for a balance. Never colour alone: always an icon and a label.
 * `labelOverride` lets callers say "owes you" / "you owe Rohan".
 */
export function BalanceChip({
  netMinor,
  labelOverride,
  size = 'md',
  className,
}: {
  netMinor: Minor;
  labelOverride?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const status = statusOf(netMinor);
  const s = STYLES[status];
  return (
    <span
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-base border-2 border-border text-status-foreground',
        s.bg,
        size === 'sm' && 'px-2 py-0.5 text-xs',
        size === 'md' && 'px-2.5 py-1 text-sm',
        size === 'lg' && 'px-3 py-2 text-base',
        className,
      )}
    >
      <s.Icon aria-hidden="true" className={cn('shrink-0', size === 'lg' ? 'size-5' : 'size-4')} strokeWidth={2.5} />
      <span className="font-heading font-bold">{labelOverride ?? s.label}</span>
      {status !== 'settled' && <Amount minor={Math.abs(netMinor)} />}
    </span>
  );
}
