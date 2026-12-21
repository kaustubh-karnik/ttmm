import { useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  white: { bg: 'bg-secondary-background', fill: 'var(--secondary-background)' },
  main: { bg: 'bg-main', fill: 'var(--main)' },
} as const;

/**
 * A paper bill stub: square top corners rounded, bottom edge torn into teeth.
 * The teeth are an SVG pattern (paper fill + black outline) hanging below the box;
 * `.stub` adds the border and a drop-shadow that follows the teeth.
 */
export function Stub({
  tone = 'white',
  className,
  children,
  ...props
}: ComponentProps<'section'> & { tone?: keyof typeof TONES }) {
  const id = `tear-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const t = TONES[tone];
  return (
    <section className={cn('stub', t.bg, className)} {...props}>
      {children}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-full -left-[2px] h-[13px] w-[calc(100%+4px)]"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id={id} width="24" height="40" patternUnits="userSpaceOnUse">
            <path d="M0 0H24L12 11Z" fill={t.fill} />
            <path d="M-0.5 0L12 11.2L24.5 0" fill="none" stroke="#000" strokeWidth="2.2" strokeLinejoin="miter" />
          </pattern>
        </defs>
        <rect width="100%" height="13" fill={`url(#${id})`} />
        {/* side borders carried down to the first tooth */}
        <rect x="0" y="0" width="2" height="2" fill="#000" />
        <rect x="100%" y="0" width="2" height="2" fill="#000" transform="translate(-2 0)" />
      </svg>
    </section>
  );
}
