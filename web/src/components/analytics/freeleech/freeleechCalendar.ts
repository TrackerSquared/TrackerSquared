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

export interface MonthDay {
  date: Date;
  // False for the days of the months either side that fill out the weeks.
  inMonth: boolean;
}

// The month (0 for January) as Monday-to-Sunday weeks, from the week holding
// its 1st to the week holding its last day.
export function monthWeeks(year: number, month: number): MonthDay[][] {
  const weeks: MonthDay[][] = [];
  const last = new Date(year, month + 1, 0);
  for (let monday = startOfWeek(new Date(year, month, 1)); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      return { date, inMonth: date.getMonth() === month };
    }));
  }
  return weeks;
}

// Whole days from one local midnight to another. Rounded, as a day across a
// clock change is 23 or 25 hours long.
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86400_000);

export interface WeekSegment {
  event: TrackerEvent;
  // The day it starts on in the week, 0 for Monday, and how many days it covers.
  startCol: number;
  span: number;
  // The row it's drawn in, 0 at the top, so segments in a row never overlap.
  lane: number;
  // It started before the week, or runs on after it.
  continuesBefore: boolean;
  continuesAfter: boolean;
}

// The parts of events that fall in the week starting on Monday weekStart, laid
// out in rows. A day counts as for dayCoverage: an end at exactly midnight
// doesn't reach the next day. Earlier and longer segments get the top rows.
export function weekSegments(events: readonly TrackerEvent[], weekStart: Date): WeekSegment[] {
  const weekEnd = addDays(weekStart, 7);
  const segments = events
    .filter((e) => e.starts_at < weekEnd && e.ends_at > weekStart)
    .map((e) => {
      const first = e.starts_at < weekStart ? weekStart : startOfDay(e.starts_at);
      const last = e.ends_at > weekEnd ? addDays(weekEnd, -1) : startOfDay(new Date(e.ends_at.getTime() - 1));
      const startCol = daysBetween(weekStart, first);
      return {
        event: e,
        startCol,
        span: daysBetween(first, last) + 1,
        lane: 0,
        continuesBefore: e.starts_at < weekStart,
        continuesAfter: e.ends_at > weekEnd,
      };
    })
    .sort((a, b) => a.startCol - b.startCol || b.span - a.span || a.event.starts_at.getTime() - b.event.starts_at.getTime());
  // Each lane's last day taken so far.
  const laneEnds: number[] = [];
  for (const s of segments) {
    const lane = laneEnds.findIndex((end) => end < s.startCol);
    s.lane = lane === -1 ? laneEnds.length : lane;
    laneEnds[s.lane] = s.startCol + s.span - 1;
  }
  return segments;
}

// The events running at any point on a local day, in start order.
export function eventsOnDay(events: readonly TrackerEvent[], day: Date): TrackerEvent[] {
  const start = startOfDay(day);
  const end = addDays(start, 1);
  return events
    .filter((e) => e.starts_at < end && e.ends_at > start)
    .sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
}
