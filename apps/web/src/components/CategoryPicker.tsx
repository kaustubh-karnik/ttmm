import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { CATEGORIES, categoryOf } from '@/lib/categories';
import { cn } from '@/lib/utils';

/**
 * The expense's category: one compact line showing the current pick (guessed from the description
 * until you choose), which opens a grid of all categories.
 */
export function CategoryPicker({ value, guessed, onChange }: { value: string; guessed: boolean; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const c = categoryOf(value);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="tap flex items-center gap-3 self-start rounded-base py-1 pr-2 text-left max-sm:w-full"
      >
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-base border-2 border-border text-xl', c.bg)} aria-hidden="true">
          {c.emoji}
        </span>
        <span className="leading-tight">
          <span className="block text-sm text-muted">Category{guessed && value !== 'general' ? ' (guessed)' : ''}</span>
          <span className="font-heading font-bold">{c.label}</span>
        </span>
        <ChevronDown className={cn('size-5 transition-transform max-sm:ml-auto', open && 'rotate-180')} aria-hidden="true" strokeWidth={2.5} />
      </button>
      {open && (
        <div id={id} role="radiogroup" aria-label="Category" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CATEGORIES.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === value}
              onClick={() => {
                onChange(k.id);
                setOpen(false);
              }}
              className={cn(
                'flex min-h-11 min-w-0 items-center gap-2 rounded-base border-2 border-border px-2.5 text-left text-sm leading-tight font-bold break-words',
                k.id === value ? `${k.bg} shadow-sm` : 'bg-secondary-background hover:bg-background',
              )}
            >
              <span aria-hidden="true" className="text-lg">
                {k.emoji}
              </span>
              {k.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
