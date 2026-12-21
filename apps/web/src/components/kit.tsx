import { ArrowLeft, Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { initialsOf } from '@/components/UserAvatar';
import { cn } from '@/lib/utils';
import { categoryOf, guessCategory } from '@/lib/categories';

/** Small building blocks shared by the group and expense screens. */

const DOT_COLORS = ['bg-main', 'bg-accent', 'bg-owed', 'bg-info', 'bg-owe', 'bg-[#FFB3DE]', 'bg-[#B8F2E6]', 'bg-settled'];

/** A stable colour per person within a group (by their position in the member list). */
export const dotColor = (index: number) => DOT_COLORS[((index % DOT_COLORS.length) + DOT_COLORS.length) % DOT_COLORS.length];

export function PersonDot({ name, index, size = 'md', className }: { name: string; index: number; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full border-2 border-border font-heading font-bold text-main-foreground',
        dotColor(index),
        size === 'sm' && 'size-7 text-[0.7rem]',
        size === 'md' && 'size-10 text-sm',
        size === 'lg' && 'size-14 text-lg',
        className,
      )}
    >
      {initialsOf(name) || '?'}
    </span>
  );
}

/** A person you can tick on or off (participants, payers). 44px tall. */
export function PersonToggle({
  name,
  dotName,
  index,
  checked,
  onChange,
  disabled,
}: {
  name: string;
  /** Name for the initials, when the label is "You". */
  dotName?: string;
  index: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'tap inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-full border-2 border-border py-1 pr-3.5 pl-1 font-semibold transition-[transform,box-shadow] duration-100',
        checked ? 'bg-accent shadow-sm' : 'bg-secondary-background text-muted',
        disabled && 'opacity-50',
      )}
    >
      <PersonDot name={dotName ?? name} index={index} size="sm" className={cn(!checked && 'grayscale opacity-60')} />
      <span className={cn('min-w-0 truncate', !checked && 'line-through decoration-2')}>{name}</span>
      {checked && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
    </button>
  );
}

/** A row of mutually exclusive options (radio group). Scrolls sideways on small screens. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex flex-wrap gap-2 max-sm:*:grow', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-11 shrink-0 rounded-base border-2 border-border px-3.5 font-heading font-bold whitespace-nowrap transition-[transform,box-shadow] duration-100',
            value === o.value ? 'bg-main shadow-sm' : 'bg-secondary-background',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Page title with an optional back link. */
export function PageHeader({ title, back, backLabel = 'Back', children }: { title: ReactNode; back?: string; backLabel?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      {back && (
        <Link to={back} className="tap -ml-1 inline-flex items-center gap-1.5 self-start rounded-base px-1 font-semibold text-muted hover:text-foreground">
          <ArrowLeft className="size-5" aria-hidden="true" /> {backLabel}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="min-w-0 text-4xl break-words sm:text-5xl">{title}</h1>
        {children}
      </div>
    </header>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <section className="panel flex flex-col items-center gap-4 px-6 py-10 text-center">
      <span className="grid size-16 place-items-center rounded-full border-2 border-border bg-accent shadow-shadow text-3xl">{icon}</span>
      <div>
        <h2 className="text-2xl">{title}</h2>
        {children && <p className="mx-auto mt-1 max-w-[40ch] text-muted">{children}</p>}
      </div>
      {action}
    </section>
  );
}

/** Small "not synced yet" marker for rows still in the outbox. */
export function PendingMark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-semibold text-muted', className)}>
      <span className="size-2 rounded-full border border-border bg-info" aria-hidden="true" />
      Not synced yet
    </span>
  );
}

/** Form field: label, control, hint/error. */
export function Field({ label, htmlFor, hint, error, children, className }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={htmlFor} className="font-heading text-base font-bold">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm font-semibold text-[#B42318]" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-muted">{hint}</p>
      )}
    </div>
  );
}

/** An expense's category as an emoji tile. Old expenses with no category get a guess from their description. */
export function CategoryTile({ category, description, size = 'md' }: { category?: string; description: string; size?: 'md' | 'lg' }) {
  const c = categoryOf(!category || category === 'general' ? guessCategory(description) : category);
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-base border-2 border-border', c.bg, size === 'lg' ? 'size-14 text-3xl' : 'size-11 text-2xl')}
      role="img"
      aria-label={c.label}
      title={c.label}
    >
      <span aria-hidden="true">{c.emoji}</span>
    </span>
  );
}
