import type { BonusConversionTarget, Stats, TrackerDataPoint } from "../types/tracker";
import { calculateEffectiveBuffer } from "./bonusConversion.ts";

// "effectiveBuffer" is buffer plus bonus points converted to upload at each
// tracker's best rate, as the summary shows it when the two are combined.
export type FleetMetric = "buffer" | "effectiveBuffer" | "upload" | "bonus";

export interface FleetPoint {
  timestamp: number;
  value: number;
}

interface Known {
  upload: number | null;
  download: number | null;
  bonus: number | null;
}

function valueOf(known: Known, metric: FleetMetric, target: BonusConversionTarget | undefined): number | null {
  switch (metric) {
    case "upload":
      return known.upload;
    case "bonus":
      return known.bonus;
    case "buffer":
      return known.upload == null || known.download == null ? null : known.upload - known.download;
    case "effectiveBuffer":
      if (known.upload == null || known.download == null) return null;
      return calculateEffectiveBuffer(known.upload - known.download, known.bonus, target, {
        upload: known.upload,
        download: known.download,
      });
  }
}

// One fleet-wide total per time bucket, for a sparkline.
//
// Each tracker's latest value in a bucket counts, and a tracker that sent
// nothing in a bucket keeps its last value, so the total doesn't dip when one
// tracker is quiet. Trackers start from `baseline` (their values when the range
// began, keyed by tracker id), which also gives a first point at `from`. A
// tracker with no baseline joins the total from its first point.
//
// Buckets are `bucketMs` wide, counted from the Unix epoch, matching how the
// server downsamples. A bucket's point sits at its newest datapoint's time.
//
// `targets` holds each tracker's bonus-to-upload conversion, used only for
// "effectiveBuffer"; a tracker without one counts its plain buffer.
export function fleetSeries(
  points: TrackerDataPoint[],
  metric: FleetMetric,
  bucketMs: number,
  from: number,
  baseline: Map<number, Partial<Stats>>,
  targets: Map<number, BonusConversionTarget> = new Map()
): FleetPoint[] {
  return fleetSeriesByTracker(points, metric, bucketMs, from, baseline, targets).map(({ timestamp, values }) => ({
    timestamp,
    value: [...values.values()].reduce((a, b) => a + b, 0),
  }));
}

export interface TrackerFleetPoint {
  timestamp: number;
  // Each tracker's value at this point, for trackers that have one.
  values: Map<number, number>;
}

// The same points as fleetSeries, before summing: each tracker's value per
// bucket, for a chart of what makes up the total.
export function fleetSeriesByTracker(
  points: TrackerDataPoint[],
  metric: FleetMetric,
  bucketMs: number,
  from: number,
  baseline: Map<number, Partial<Stats>>,
  targets: Map<number, BonusConversionTarget> = new Map()
): TrackerFleetPoint[] {
  const state = new Map<number, Known>();
  for (const [id, b] of baseline) {
    state.set(id, { upload: b.upload ?? null, download: b.download ?? null, bonus: b.bonus_points ?? null });
  }
  const snapshot = () => {
    const values = new Map<number, number>();
    for (const [id, known] of state) {
      const v = valueOf(known, metric, targets.get(id));
      if (v != null) values.set(id, v);
    }
    return values;
  };

  const series: TrackerFleetPoint[] = [];
  const start = snapshot();
  if (start.size > 0) series.push({ timestamp: from, values: start });

  const sorted = [...points].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  let i = 0;
  while (i < sorted.length) {
    const bucket = Math.floor(sorted[i].timestamp.getTime() / bucketMs);
    let newest = 0;
    // Points are in time order, so later points in the bucket overwrite earlier ones.
    for (; i < sorted.length && Math.floor(sorted[i].timestamp.getTime() / bucketMs) === bucket; i++) {
      const p = sorted[i];
      const known = state.get(p.tracker_id) ?? { upload: null, download: null, bonus: null };
      state.set(p.tracker_id, {
        upload: p.upload ?? known.upload,
        download: p.download ?? known.download,
        bonus: p.bonus_points ?? known.bonus,
      });
      newest = p.timestamp.getTime();
    }
    const values = snapshot();
    if (values.size > 0) series.push({ timestamp: Math.max(newest, from), values });
  }
  return series;
}

export type StackKey = number | "others";

export interface FleetStack {
  // The trackers drawn on their own, biggest last value first, then "others"
  // if any were folded together.
  keys: StackKey[];
  // One row per point: the timestamp, then each key's value under String(key).
  rows: ({ timestamp: number } & Record<string, number>)[];
}

// A per-tracker series for a stacked chart: the `top` trackers by size of
// their last value each get a layer, and the rest are summed into "others".
export function stackFleet(series: TrackerFleetPoint[], top: number): FleetStack {
  const last = new Map<number, number>();
  for (const point of series) for (const [id, v] of point.values) last.set(id, v);
  const ranked = [...last.keys()].sort((a, b) => Math.abs(last.get(b)!) - Math.abs(last.get(a)!));
  const shown = ranked.slice(0, top);
  const keys: StackKey[] = ranked.length > top ? [...shown, "others"] : shown;
  const rows = series.map(({ timestamp, values }) => {
    const row: { timestamp: number } & Record<string, number> = { timestamp };
    for (const id of shown) row[String(id)] = values.get(id) ?? 0;
    if (ranked.length > top) {
      let others = 0;
      for (const [id, v] of values) if (!shown.includes(id)) others += v;
      row.others = others;
    }
    return row;
  });
  return { keys, rows };
}
