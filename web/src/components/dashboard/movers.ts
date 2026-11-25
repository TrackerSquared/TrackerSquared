import type { BonusConversionTarget, Stats, Tracker, TrackerWithStats } from "../../types/tracker";
import { calculateEffectiveBuffer } from "../../utils/bonusConversion.ts";
import { bufferOf, bufferRatioOf } from "../../utils/buffer.ts";

// "effectiveBuffer" is buffer plus bonus points converted to upload at the
// tracker's best rate, as the summary shows it when the two are combined.
export type MoverMetric = "upload" | "buffer" | "effectiveBuffer" | "bonus" | "ratio";

export interface Mover {
  tracker: Tracker;
  change: number;
  // The metric's value now, when it can be told.
  current: number | null;
  // The change as a share of where it started (0.1 is +10%). Null when it
  // started at zero or can't be told.
  pct: number | null;
}

function ratio(upload: number | null | undefined, download: number | null | undefined): number | null {
  if (upload == null || download == null || download <= 0) return null;
  return upload / download;
}

function effectiveBuffer(s: Stats, bonusPoints: number | null, target: BonusConversionTarget | undefined, ratio: number): number | null {
  const real = bufferOf(s.upload, s.download, ratio);
  if (real == null) return null;
  return calculateEffectiveBuffer(real, bonusPoints, target, ratio, { upload: s.upload, download: s.download });
}

// A metric's value at one end of the range, or null when it can't be told.
function valueAt(tracker: Tracker, s: Stats, bonusFallback: number | null, metric: MoverMetric): number | null {
  switch (metric) {
    case "upload":
      return s.upload ?? null;
    case "buffer":
      return bufferOf(s.upload, s.download, bufferRatioOf(tracker.definition));
    case "effectiveBuffer":
      return effectiveBuffer(s, s.bonus_points ?? bonusFallback, tracker.definition?.bonus_conversion?.upload, bufferRatioOf(tracker.definition));
    case "bonus":
      return s.bonus_points ?? null;
    case "ratio":
      return ratio(s.upload, s.download);
  }
}

// How much one metric changed over the range, or null when it can't be told
// (no stats, a missing value, or a ratio with nothing downloaded).
export function metricChange(tracker: Tracker, stats: TrackerWithStats["stats"], metric: MoverMetric): number | null {
  if (!stats) return null;
  const { current, previous, delta } = stats;
  switch (metric) {
    case "upload":
      return delta.upload ?? null;
    case "buffer":
      return bufferOf(delta.upload, delta.download, bufferRatioOf(tracker.definition));
    case "effectiveBuffer": {
      // A start with no bonus figure counts as the current one, like the summary does.
      const target = tracker.definition?.bonus_conversion?.upload;
      const ratio = bufferRatioOf(tracker.definition);
      const now = effectiveBuffer(current, current.bonus_points ?? null, target, ratio);
      const before = effectiveBuffer(previous, previous.bonus_points ?? current.bonus_points ?? null, target, ratio);
      return now == null || before == null ? null : now - before;
    }
    case "bonus":
      return delta.bonus_points ?? null;
    case "ratio": {
      const now = ratio(current.upload, current.download);
      const before = ratio(previous.upload, previous.download);
      return now == null || before == null ? null : now - before;
    }
  }
}

// The trackers whose metric moved most over the range, either way, biggest
// first. Trackers that didn't move are left out.
export function rankMovers(trackersWithStats: TrackerWithStats[], metric: MoverMetric, limit = Infinity): Mover[] {
  const movers: Mover[] = [];
  for (const { tracker, stats } of trackersWithStats) {
    const change = metricChange(tracker, stats, metric);
    if (change == null || change === 0 || !Number.isFinite(change) || !stats) continue;
    const current = valueAt(tracker, stats.current, null, metric);
    const start = current == null ? null : current - change;
    const pct = start == null || start === 0 ? null : change / Math.abs(start);
    movers.push({ tracker, change, current, pct });
  }
  return movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
}

// Movers split by direction, each biggest first.
export function splitMovers(movers: Mover[]): { rising: Mover[]; falling: Mover[] } {
  return { rising: movers.filter((m) => m.change > 0), falling: movers.filter((m) => m.change < 0) };
}
