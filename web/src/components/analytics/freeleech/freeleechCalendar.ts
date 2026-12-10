import type { TrackerEvent } from "../../../types/trackerEvents";

// Calendar days are local days, and weeks start on Monday.

// A local day as "YYYY-MM-DD", for keying days.
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

// Local midnight of the day a time falls on.
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Monday on or before a day.
export function startOfWeek(date: Date): Date {
  return addDays(startOfDay(date), -((date.getDay() + 6) % 7));
}

export interface CalendarDay {
  date: Date;
  // False for the days before 1 January and after 31 December that fill out
  // the first and last weeks.
  inYear: boolean;
}

// The year as Monday-to-Sunday weeks, from the week holding 1 January to the
// week holding 31 December.
export function yearWeeks(year: number): CalendarDay[][] {
  const weeks: CalendarDay[][] = [];
  const last = new Date(year, 11, 31);
  for (let monday = startOfWeek(new Date(year, 0, 1)); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      return { date, inYear: date.getFullYear() === year };
    }));
  }
  return weeks;
}

// Each day of the year that had freeleech at any point, by dayKey, with the
// events running on it in start order. Upcoming events count, so planned
// freeleech shows ahead.
export function dayCoverage(events: readonly TrackerEvent[], year: number): Map<string, TrackerEvent[]> {
  const coverage = new Map<string, TrackerEvent[]>();
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year + 1, 0, 1);
  const sorted = [...events].sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
  for (const e of sorted) {
    if (e.ends_at <= yearStart || e.starts_at >= yearEnd) continue;
    // A day counts if the event runs at any point in it; an end at exactly
    // midnight doesn't reach the next day.
    for (let day = startOfDay(e.starts_at < yearStart ? yearStart : e.starts_at); day < e.ends_at && day < yearEnd; day = addDays(day, 1)) {
      const key = dayKey(day);
      coverage.set(key, [...(coverage.get(key) ?? []), e]);
    }
  }
  return coverage;
}

// How many different trackers had freeleech in a day's events.
export function trackerCount(events: readonly TrackerEvent[]): number {
  return new Set(events.map((e) => e.tracker_slug)).size;
}
