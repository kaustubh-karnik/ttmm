import type { MemberId, Minor } from './money';

/** ISO date "YYYY-MM-DD" (no time zone games: trips are about calendar days). */
export type IsoDate = string;

const DAY_MS = 86_400_000;

function toUtcDay(iso: IsoDate): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new Error(`Not a date: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

/** Day 1 is the trip's start date. Dates before the trip give null. */
export function dayNumber(date: IsoDate, tripStart: IsoDate): number | null {
  const n = toUtcDay(date) - toUtcDay(tripStart) + 1;
  return n >= 1 ? n : null;
}

/** Date of "Day n" of a trip. */
export function dateOfDay(n: number, tripStart: IsoDate): IsoDate {
  const d = new Date((toUtcDay(tripStart) + n - 1) * DAY_MS);
  return d.toISOString().slice(0, 10);
}

/** Number of days in a trip (inclusive), or null if open-ended. */
export function tripLength(start: IsoDate, end?: IsoDate | null): number | null {
  if (!end) return null;
  const n = toUtcDay(end) - toUtcDay(start) + 1;
  return n >= 1 ? n : null;
}

/** "Day 3 · Hotel lunch" */
export function expenseTitle(description: string, day: number | null | undefined): string {
  const d = description.trim() || 'Expense';
  return day ? `Day ${day} · ${d}` : d;
}

export interface TimelineExpense {
  id: string;
  description: string;
  date: IsoDate;
  /** Set by hand when the user picks a day; otherwise derived from the date. */
  dayNumber?: number | null;
  amountMinor: Minor;
  participantMemberIds: MemberId[];
  paidByMemberIds: MemberId[];
}

export interface DaySection<E extends TimelineExpense> {
  /** null = expenses not tied to a trip day (no start date, or before the trip). */
  day: number | null;
  date: IsoDate | null;
  totalMinor: Minor;
  expenses: E[];
}

export function resolveDay(e: TimelineExpense, tripStart?: IsoDate | null): number | null {
  if (e.dayNumber) return e.dayNumber;
  return tripStart ? dayNumber(e.date, tripStart) : null;
}

export interface TimelineFilter {
  day?: number | null;
  /** Only expenses this member took part in or paid for. */
  memberId?: MemberId | null;
}

/** Group a trip's expenses into day sections (latest day first) with per-day totals. */
export function buildTimeline<E extends TimelineExpense>(
  expenses: readonly E[],
  tripStart?: IsoDate | null,
  filter: TimelineFilter = {},
): DaySection<E>[] {
  const sections = new Map<number | null, DaySection<E>>();
  for (const e of expenses) {
    if (filter.memberId && !e.participantMemberIds.includes(filter.memberId) && !e.paidByMemberIds.includes(filter.memberId)) {
      continue;
    }
    const day = resolveDay(e, tripStart);
    if (filter.day !== undefined && filter.day !== null && day !== filter.day) continue;
    let s = sections.get(day);
    if (!s) {
      s = { day, date: day && tripStart ? dateOfDay(day, tripStart) : null, totalMinor: 0, expenses: [] };
      sections.set(day, s);
    }
    s.expenses.push(e);
    s.totalMinor += e.amountMinor;
  }
  const list = [...sections.values()];
  for (const s of list) s.expenses.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // Days descending, "no day" section last.
  return list.sort((a, b) => (a.day === null ? 1 : b.day === null ? -1 : b.day - a.day));
}
