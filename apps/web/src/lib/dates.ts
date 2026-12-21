/** Calendar dates as "YYYY-MM-DD" in the user's own time zone (a dinner at 11pm is still that day). */
export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};

/** "Tue, 24 Dec" (adds the year when it isn't this year). */
export function formatDate(iso: string, opts: { weekday?: boolean } = {}): string {
  const d = parse(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', {
    weekday: opts.weekday === false ? undefined : 'short',
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
}

/** "24–28 Dec", "30 Dec – 2 Jan", or "From 24 Dec". */
export function formatDateRange(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start) return null;
  const s = parse(start);
  if (!end) return `From ${formatDate(start, { weekday: false })}`;
  const e = parse(end);
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    return `${s.getDate()}–${formatDate(end, { weekday: false })}`;
  }
  return `${formatDate(start, { weekday: false })} – ${formatDate(end, { weekday: false })}`;
}

/** "December 2026" */
export function monthLabel(iso: string): string {
  return parse(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

/** "just now", "5 min ago", "3 hours ago", "Yesterday", or a date. */
export function timeAgo(iso: string | undefined): string {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const days = Math.round(h / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(todayIso(new Date(iso)), { weekday: false });
}
