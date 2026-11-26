import type { Stats, TrackerDataPoint } from "../types/tracker";
import { calculateEffectiveBuffer } from "./bonusConversion.ts";
import { bufferOf, type BufferContext } from "./buffer.ts";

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

// A tracker missing from the contexts is worked out at 1.0 with no conversion.
const PLAIN: BufferContext = { bufferRatio: 1 };

function valueOf(known: Known, metric: FleetMetric, ctx: BufferContext): number | null {
  switch (metric) {
    case "upload":
      return known.upload;
    case "bonus":
      return known.bonus;
    case "buffer":
      return bufferOf(known.upload, known.download, ctx.bufferRatio);
    case "effectiveBuffer":
      return calculateEffectiveBuffer(bufferOf(known.upload, known.download, ctx.bufferRatio), known.bonus, ctx.conversion, ctx.bufferRatio, {
        upload: known.upload,
        download: known.download,
      });
  }
}

function sum(state: Map<string, Known>, metric: FleetMetric, contexts: Map<string, BufferContext>): number | null {
  let total = 0;
  let any = false;
  for (const [id, known] of state) {
    const v = valueOf(known, metric, contexts.get(id) ?? PLAIN);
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
// began, keyed by tracker slug), which also gives a first point at `from`. A
// tracker with no baseline joins the total from its first point.
//
// Buckets are `bucketMs` wide, counted from the Unix epoch, matching how the
// server downsamples. A bucket's point sits at its newest datapoint's time.
//
// `contexts` holds each tracker's buffer ratio and bonus-to-upload conversion
// (see bufferContexts), used for the buffer metrics; a tracker without a
// conversion counts its plain buffer.
export function fleetSeries(
  points: TrackerDataPoint[],
  metric: FleetMetric,
  bucketMs: number,
  from: number,
  baseline: Map<string, Partial<Stats>>,
  contexts: Map<string, BufferContext> = new Map()
): FleetPoint[] {
  const state = new Map<string, Known>();
  for (const [id, b] of baseline) {
    state.set(id, { upload: b.upload ?? null, download: b.download ?? null, bonus: b.bonus_points ?? null });
  }

  const series: FleetPoint[] = [];
  const start = sum(state, metric, contexts);
  if (start != null) series.push({ timestamp: from, value: start });

  const sorted = [...points].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  let i = 0;
  while (i < sorted.length) {
    const bucket = Math.floor(sorted[i].timestamp.getTime() / bucketMs);
    let newest = 0;
    // Points are in time order, so later points in the bucket overwrite earlier ones.
    for (; i < sorted.length && Math.floor(sorted[i].timestamp.getTime() / bucketMs) === bucket; i++) {
      const p = sorted[i];
      const known = state.get(p.tracker_slug) ?? { upload: null, download: null, bonus: null };
      state.set(p.tracker_slug, {
        upload: p.upload ?? known.upload,
        download: p.download ?? known.download,
        bonus: p.bonus_points ?? known.bonus,
      });
      newest = p.timestamp.getTime();
    }
    const total = sum(state, metric, contexts);
    if (total != null) series.push({ timestamp: Math.max(newest, from), value: total });
  }
  return series;
}
