import { cn } from '@/lib/utils';

/**
 * The split coin: one coin cut in two and pulled apart.
 * Saffron half = "tu tera" (yours), jamun half = "main mera" (mine).
 * Keep in sync with public/favicon.svg.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('size-10 shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {/* hard shadows */}
      <g fill="#000" transform="translate(3 3)">
        <path d="M28 9a23 23 0 0 0 0 46Z" />
        <path d="M34 5a23 23 0 0 1 0 46Z" />
      </g>
      <g stroke="#000" strokeWidth="3" strokeLinejoin="round">
        <path d="M28 9a23 23 0 0 0 0 46Z" fill="#FFC93C" />
        <path d="M34 5a23 23 0 0 1 0 46Z" fill="#A88BFF" />
      </g>
      {/* coin rims */}
      <g fill="none" stroke="#000" strokeWidth="2.5" strokeLinecap="round">
        <path d="M28 17a15 15 0 0 0 0 30" />
        <path d="M34 13a15 15 0 0 1 0 30" />
      </g>
    </svg>
  );
}

/** Mark + lowercase wordmark. `tagline` adds "Tu Tera, Main Mera" under it. */
export function Logo({ className, tagline = false, size = 'md' }: { className?: string; tagline?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark className={size === 'lg' ? 'size-14' : size === 'sm' ? 'size-8' : 'size-10'} />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-heading font-extrabold tracking-[-0.04em] [font-stretch:85%]',
            size === 'lg' ? 'text-4xl' : size === 'sm' ? 'text-xl' : 'text-2xl',
          )}
        >
          ttmm
        </span>
        {tagline && <span className="mt-1 text-xs font-semibold text-muted">Tu Tera, Main Mera</span>}
      </span>
    </span>
  );
}
