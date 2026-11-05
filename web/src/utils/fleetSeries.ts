import type { Stats, TrackerDataPoint } from "../types/tracker";

export type FleetMetric = "buffer" | "upload" | "bonus";

export interface FleetPoint {
  timestamp: number;
  value: number;
}

interface Known {
  upload: number | null;
  download: number | null;
  bonus: number | null;
}

function valueOf(known: Known, metric: FleetMetric): number | null {
  switch (metric) {
    case "upload":
      return known.upload;
    case "bonus":
      return known.bonus;
    case "buffer":
      return known.upload == null || known.download == null ? null : known.upload - known.download;
  }
}

function sum(state: Map<number, Known>, metric: FleetMetric): number | null {
  let total = 0;
  let any = false;
  for (const known of state.values()) {
    const v = valueOf(known, metric);
    if (v == null) continue;
    total += v;
    any = true;
  }
  return any ? total : null;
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
export function fleetSeries(
  points: TrackerDataPoint[],
  metric: FleetMetric,
  bucketMs: number,
  from: number,
  baseline: Map<number, Partial<Stats>>
): FleetPoint[] {
  const state = new Map<number, Known>();
  for (const [id, b] of baseline) {
    state.set(id, { upload: b.upload ?? null, download: b.download ?? null, bonus: b.bonus_points ?? null });
  }

  const series: FleetPoint[] = [];
  const start = sum(state, metric);
  if (start != null) series.push({ timestamp: from, value: start });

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
    const total = sum(state, metric);
    if (total != null) series.push({ timestamp: Math.max(newest, from), value: total });
  }
  return series;
}
