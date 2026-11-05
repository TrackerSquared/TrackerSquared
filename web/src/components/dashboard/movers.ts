import type { BonusConversionTarget, Stats, Tracker, TrackerWithStats } from "../../types/tracker";
import { calculateEffectiveBuffer } from "../../utils/bonusConversion.ts";

// "effectiveBuffer" is buffer plus bonus points converted to upload at the
// tracker's best rate, as the summary shows it when the two are combined.
export type MoverMetric = "upload" | "buffer" | "effectiveBuffer" | "bonus" | "ratio";

export interface Mover {
  tracker: Tracker;
  change: number;
}

function ratio(upload: number | null | undefined, download: number | null | undefined): number | null {
  if (upload == null || download == null || download <= 0) return null;
  return upload / download;
}

function effectiveBuffer(s: Stats, bonusPoints: number | null, target?: BonusConversionTarget): number | null {
  if (s.upload == null || s.download == null) return null;
  return calculateEffectiveBuffer(s.upload - s.download, bonusPoints, target, { upload: s.upload, download: s.download });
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
      if (delta.upload == null || delta.download == null) return null;
      return delta.upload - delta.download;
    case "effectiveBuffer": {
      // A start with no bonus figure counts as the current one, like the summary does.
      const target = tracker.definition?.bonus_conversion?.upload;
      const now = effectiveBuffer(current, current.bonus_points ?? null, target);
      const before = effectiveBuffer(previous, previous.bonus_points ?? current.bonus_points ?? null, target);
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
export function rankMovers(trackersWithStats: TrackerWithStats[], metric: MoverMetric, limit: number): Mover[] {
  const movers: Mover[] = [];
  for (const { tracker, stats } of trackersWithStats) {
    const change = metricChange(tracker, stats, metric);
    if (change == null || change === 0 || !Number.isFinite(change)) continue;
    movers.push({ tracker, change });
  }
  return movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
}
