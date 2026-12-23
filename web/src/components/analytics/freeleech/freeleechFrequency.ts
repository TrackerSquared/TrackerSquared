import type { TrackerEvent } from "../../../types/trackerEvents";
import { bySoonestEnd } from "../../../utils/trackerEvents.ts";

const DAY = 86400_000;

export type FreeleechPeriod = "3M" | "1y" | "all";

export interface TimeWindow {
  start: number;
  end: number;
  // The period reached back before anything was recorded, so it starts at
  // the first recorded event instead.
  fromFirstEvent: boolean;
}

// Events that have happened or are happening: upcoming ones aren't part of
// how often freeleech has run.
const started = (events: readonly TrackerEvent[]) => events.filter((e) => e.state !== "scheduled");

const PERIOD_DAYS: Record<Exclude<FreeleechPeriod, "all">, number> = { "3M": 90, "1y": 365 };

// The span a period covers, ending now. Nothing was recorded before the
// first event (across the trackers given), so no period starts earlier than
// it: a year of figures from two months of records would understate every
// share. All time starts there too. With no events it covers nothing: null.
export function periodWindow(period: FreeleechPeriod, events: readonly TrackerEvent[], now: number): TimeWindow | null {
  const starts = started(events).map((e) => e.starts_at.getTime());
  if (starts.length === 0) return null;
  const first = Math.min(...starts);
  if (period === "all") return { start: first, end: now, fromFirstEvent: true };
  const start = now - PERIOD_DAYS[period] * DAY;
  return first > start ? { start: first, end: now, fromFirstEvent: true } : { start, end: now, fromFirstEvent: false };
}

// Overlapping or touching intervals joined into one, in start order.
function merge(intervals: { start: number; end: number }[]): { start: number; end: number }[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: { start: number; end: number }[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface TrackerFrequency {
  trackerSlug: string;
  // Events that ran at any point in the window.
  events: number;
  site: number;
  personal: number;
  // Time with any freeleech running, cut to the window: site and personal
  // running at once count once.
  timeMs: number;
  // timeMs as a share of the window, 0 to 1. A tracker added during the
  // window is measured from when it was added.
  share: number;
  // The window was shortened to start when the tracker was added.
  fromAdded: boolean;
  // Each event's whole length, not cut to the window. Null with no events.
  averageMs: number | null;
  longestMs: number | null;
  // The median time between one stretch of freeleech ending and the next
  // starting. Null with fewer than two stretches.
  medianGapMs: number | null;
  // The running event ending soonest, else the latest to have ended.
  running: TrackerEvent | null;
  lastEnded: TrackerEvent | null;
}

// How often each tracker has run freeleech within the window, one entry per
// tracker given, in that order; trackers with no events get zeros and nulls.
// Events from before a tracker was added (backfilled) still count; only its
// share is measured from when it was added, if that's within the window.
export function trackerFrequency(
  events: readonly TrackerEvent[],
  trackers: readonly { slug: string; createdAt: number }[],
  window: TimeWindow | null,
): TrackerFrequency[] {
  const inWindow = window
    ? started(events).filter((e) => e.starts_at.getTime() < window.end && e.ends_at.getTime() > window.start)
    : [];
  return trackers.map(({ slug: trackerSlug, createdAt }) => {
    const fromAdded = window !== null && createdAt > window.start && createdAt < window.end;
    // The share is of the time since the tracker was added, when that's later.
    const shareStart = window ? (fromAdded ? createdAt : window.start) : 0;
    const shareSpan = window ? window.end - shareStart : 0;
    const own = inWindow.filter((e) => e.tracker_slug === trackerSlug);
    const lengths = own.map((e) => e.ends_at.getTime() - e.starts_at.getTime());
    const clipped = window
      ? merge(own.map((e) => ({ start: Math.max(e.starts_at.getTime(), window.start), end: Math.min(e.ends_at.getTime(), window.end) })))
      : [];
    const timeMs = clipped.reduce((sum, i) => sum + (i.end - i.start), 0);
    const shareTime = clipped.reduce((sum, i) => sum + Math.max(0, i.end - Math.max(i.start, shareStart)), 0);
    const stretches = merge(own.map((e) => ({ start: e.starts_at.getTime(), end: e.ends_at.getTime() })));
    const gaps = stretches.slice(1).map((s, i) => s.start - stretches[i].end);
    const running = own.filter((e) => e.state === "active").sort(bySoonestEnd)[0] ?? null;
    const lastEnded = own.filter((e) => e.state === "ended").sort((a, b) => b.ends_at.getTime() - a.ends_at.getTime())[0] ?? null;
    return {
      trackerSlug,
      events: own.length,
      site: own.filter((e) => e.kind === "freeleech").length,
      personal: own.filter((e) => e.kind === "personal_freeleech").length,
      timeMs,
      share: shareSpan > 0 ? shareTime / shareSpan : 0,
      fromAdded,
      averageMs: lengths.length > 0 ? lengths.reduce((a, b) => a + b, 0) / lengths.length : null,
      longestMs: lengths.length > 0 ? Math.max(...lengths) : null,
      medianGapMs: median(gaps),
      running,
      lastEnded,
    };
  });
}

export interface FreeleechTotals {
  // Running events, whatever the window.
  running: number;
  events: number;
  // Each tracker's time on freeleech, added up.
  timeMs: number;
}

// The headline figures: running now across the trackers given, and the
// window's totals from their frequencies.
export function freeleechTotals(events: readonly TrackerEvent[], rows: readonly TrackerFrequency[]): FreeleechTotals {
  const slugs = new Set(rows.map((r) => r.trackerSlug));
  return {
    running: events.filter((e) => e.state === "active" && slugs.has(e.tracker_slug)).length,
    events: rows.reduce((sum, r) => sum + r.events, 0),
    timeMs: rows.reduce((sum, r) => sum + r.timeMs, 0),
  };
}
