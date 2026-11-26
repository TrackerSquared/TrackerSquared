import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fleetSeries } from "./fleetSeries.ts";
import type { Stats, TrackerDataPoint } from "../types/tracker";
import type { BufferContext } from "./buffer.ts";

const HOUR = 3600_000;
const FROM = Date.parse("2026-11-01T00:00:00Z");
const at = (h: number) => new Date(FROM + h * HOUR);

function dp(trackerSlug: string, hour: number, values: Partial<Stats>): TrackerDataPoint {
  return {
    tracker_slug: trackerSlug,
    timestamp: at(hour),
    source: "aggregated",
    upload: null,
    download: null,
    bonus_points: null,
    seeding: null,
    ...values,
  };
}

const values = (s: { value: number }[]) => s.map((p) => p.value);
const noBaseline = new Map<string, Partial<Stats>>();

describe("fleetSeries", () => {
  it("sums trackers per bucket, using each tracker's latest value in it", () => {
    const series = fleetSeries(
      [dp("t1", 0.5, { upload: 10 }), dp("t1", 0.9, { upload: 12 }), dp("t2", 0.2, { upload: 5 })],
      "upload",
      HOUR,
      FROM,
      noBaseline
    );
    assert.deepEqual(values(series), [17]);
    assert.equal(series[0].timestamp, at(0.9).getTime());
  });

  it("carries a quiet tracker's last value into later buckets", () => {
    const series = fleetSeries(
      [dp("t1", 0, { upload: 10 }), dp("t2", 0, { upload: 5 }), dp("t1", 1, { upload: 20 })],
      "upload",
      HOUR,
      FROM,
      noBaseline
    );
    assert.deepEqual(values(series), [15, 25]);
  });

  it("starts from the baseline, with a first point at the range start", () => {
    const baseline = new Map<string, Partial<Stats>>([
      ["t1", { upload: 8 }],
      ["t2", { upload: 4 }],
    ]);
    const series = fleetSeries([dp("t1", 2, { upload: 10 })], "upload", HOUR, FROM, baseline);
    assert.deepEqual(series, [
      { timestamp: FROM, value: 12 },
      { timestamp: at(2).getTime(), value: 14 },
    ]);
  });

  it("adds a tracker with no baseline from its first point", () => {
    const baseline = new Map<string, Partial<Stats>>([["t1", { upload: 10 }]]);
    const series = fleetSeries([dp("t2", 3, { upload: 7 })], "upload", HOUR, FROM, baseline);
    assert.deepEqual(values(series), [10, 17]);
  });

  it("keeps a tracker's last value when a point leaves a field empty", () => {
    const series = fleetSeries(
      [dp("t1", 0, { bonus_points: 100 }), dp("t1", 1, { upload: 5 })],
      "bonus",
      HOUR,
      FROM,
      noBaseline
    );
    assert.deepEqual(values(series), [100, 100]);
  });

  it("counts buffer only for trackers with both upload and download", () => {
    const series = fleetSeries(
      [dp("t1", 0, { upload: 30, download: 10 }), dp("t2", 0, { upload: 50 })],
      "buffer",
      HOUR,
      FROM,
      noBaseline
    );
    assert.deepEqual(values(series), [20]);
  });

  it("leaves out buckets with nothing to sum, and is empty with no data", () => {
    assert.deepEqual(fleetSeries([dp("t1", 0, { upload: 5 })], "bonus", HOUR, FROM, noBaseline), []);
    assert.deepEqual(fleetSeries([], "upload", HOUR, FROM, noBaseline), []);
  });

  it("orders points by time before bucketing", () => {
    const series = fleetSeries(
      [dp("t1", 1.5, { upload: 20 }), dp("t1", 0.5, { upload: 10 }), dp("t1", 1.2, { upload: 15 })],
      "upload",
      HOUR,
      FROM,
      noBaseline
    );
    assert.deepEqual(values(series), [10, 20]);
  });

  it("adds converted bonus points to buffer, per tracker, for effectiveBuffer", () => {
    // 1 point buys 10 bytes on tracker 1; tracker 2 has no conversion.
    const contexts = new Map<string, BufferContext>([["t1", { bufferRatio: 1, conversion: { tiers: [{ points: 10, value: 100 }] } }]]);
    const series = fleetSeries(
      [
        dp("t1", 0, { upload: 300, download: 100, bonus_points: 5 }),
        dp("t2", 0, { upload: 50, download: 10, bonus_points: 1000 }),
        dp("t1", 1, { bonus_points: 20 }),
      ],
      "effectiveBuffer",
      HOUR,
      FROM,
      noBaseline,
      contexts
    );
    assert.deepEqual(values(series), [200 + 50 + 40, 200 + 200 + 40]);
  });

  it("adds up each tracker's buffer at its own buffer ratio", () => {
    const contexts = new Map<string, BufferContext>([
      ["t1", { bufferRatio: 0.4 }],
      ["t2", { bufferRatio: 1 }],
    ]);
    const series = fleetSeries(
      [dp("t1", 0, { upload: 40, download: 60 }), dp("t2", 0, { upload: 50, download: 10 })],
      "buffer",
      HOUR,
      FROM,
      noBaseline,
      contexts
    );
    // t1: 40 / 0.4 - 60 = 40; t2: 40.
    assert.deepEqual(values(series), [80]);
  });

  it("counts converted bonus at the tracker's buffer ratio", () => {
    const contexts = new Map<string, BufferContext>([
      ["t1", { bufferRatio: 0.4, conversion: { tiers: [{ points: 1, value: 4 }] } }],
    ]);
    const series = fleetSeries([dp("t1", 0, { upload: 0, download: 0, bonus_points: 10 })], "effectiveBuffer", HOUR, FROM, noBaseline, contexts);
    // 10 points is 40 of upload, worth 100 of buffer.
    assert.deepEqual(values(series), [100]);
  });
});
