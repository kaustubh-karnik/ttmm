import { useState } from 'react';
import { cn } from '@/lib/utils';

const SIZES = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-20 text-2xl' } as const;

export function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Round avatar with a black ring: the Google photo, or initials on saffron if there is none or it won't load. */
export function UserAvatar({
  name,
  url,
  size = 'md',
  className,
}: {
  name: string;
  url: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const cls = cn(SIZES[size], 'shrink-0 rounded-full border-2 border-border', className);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return url && url !== failedUrl ? (
    <img src={url} alt="" onError={() => setFailedUrl(url)} referrerPolicy="no-referrer" className={cn(cls, 'bg-main object-cover')} />
  ) : (
    <span aria-hidden="true" className={cn(cls, 'grid place-items-center bg-main font-heading font-bold text-main-foreground')}>
      {initialsOf(name)}
    </span>
  );
}
