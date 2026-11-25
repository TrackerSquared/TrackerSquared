import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { compareMetric, metricValue } from "./metricValues.ts";
import type { Stats, TrackerWithStats } from "../../types/tracker";

const EMPTY: Stats = { upload: null, download: null, bonus_points: null, seeding: null };

const GiB = 1024 ** 3;

// One tracker going from `previous` to `current`, with the delta the server
// sends: current minus previous, or null when either is missing.
function row(
  previous: Partial<Stats>,
  current: Partial<Stats>,
  tiers?: { points: number; value: number }[],
  bufferRatio?: number
): TrackerWithStats {
  const prev = { ...EMPTY, ...previous };
  const cur = { ...EMPTY, ...current };
  const delta = { ...EMPTY } as Stats;
  for (const key of new Set([...Object.keys(prev), ...Object.keys(cur)]) as Set<keyof Stats>) {
    const a = cur[key];
    const b = prev[key];
    (delta as unknown as Record<string, number | null>)[key] = a != null && b != null ? a - b : null;
  }
  return {
    tracker: {
      name: "T",
      url: "",
      slug: "t",
      join_date: null,
      is_active: true,
      last_sync: new Date(0),
      definition: {
        ...(tiers ? { bonus_conversion: { upload: { tiers } } } : {}),
        ...(bufferRatio != null ? { buffer_ratio: bufferRatio } : {}),
      } as never,
    },
    stats: { start: new Date(0), end: new Date(0), previous: prev, current: cur, delta },
    sources: [],
  };
}

describe("metricValue", () => {
  it("shows the latest value in Current and the change over a range", () => {
    const r = row({ upload: 100, download: 40, seeding: 10 }, { upload: 150, download: 50, seeding: 12 });
    assert.equal(metricValue("upload", r, "current", false), 150);
    assert.equal(metricValue("upload", r, "1w", false), 50);
    assert.equal(metricValue("seeding", r, "current", false), 12);
    assert.equal(metricValue("seeding", r, "1d", false), 2);
  });

  it("works out ratio and buffer, and their changes", () => {
    const r = row({ upload: 100, download: 100 }, { upload: 300, download: 100 });
    assert.equal(metricValue("ratio", r, "current", false), 3);
    assert.equal(metricValue("ratio", r, "1M", false), 2);
    assert.equal(metricValue("buffer", r, "current", false), 200);
    assert.equal(metricValue("buffer", r, "1M", false), 200);
  });

  it("has no change when the start of the range is missing", () => {
    const r = row({}, { upload: 150, download: 50, tokens: 3 });
    assert.equal(metricValue("upload", r, "1w", false), null);
    assert.equal(metricValue("ratio", r, "1w", false), null);
    assert.equal(metricValue("buffer", r, "1w", false), null);
    assert.equal(metricValue("tokens", r, "1w", false), null);
  });

  it("has no ratio change when either end has nothing downloaded", () => {
    const r = row({ upload: 10, download: 0 }, { upload: 20, download: 10 });
    assert.equal(metricValue("ratio", r, "1w", false), null);
  });

  it("is null for a tracker with no stats", () => {
    const r = { ...row({}, {}), stats: null };
    assert.equal(metricValue("upload", r, "current", false), null);
    assert.equal(metricValue("buffer", r, "1w", true), null);
  });

  it("adds bonus points to buffer only when combining is on", () => {
    const tiers = [{ points: 1000, value: GiB }];
    const r = row(
      { upload: 10 * GiB, download: 5 * GiB, bonus_points: 0 },
      { upload: 10 * GiB, download: 5 * GiB, bonus_points: 1000 },
      tiers
    );
    assert.equal(metricValue("buffer", r, "current", false), 5 * GiB);
    assert.equal(metricValue("buffer", r, "current", true), 6 * GiB);
    // The buffer change counts the points earned over the range.
    assert.equal(metricValue("buffer", r, "1w", false), 0);
    assert.equal(metricValue("buffer", r, "1w", true), GiB);
  });

  it("works buffer out at the tracker's buffer ratio", () => {
    // 0.4, like LST: 40 GiB up and 60 GiB down is 40 GiB of buffer.
    const r = row({ upload: 20 * GiB, download: 50 * GiB }, { upload: 40 * GiB, download: 60 * GiB }, undefined, 0.4);
    assert.equal(metricValue("buffer", r, "current", false), 40 * GiB);
    // Up 20 GiB is 50 GiB of buffer, less the 10 GiB downloaded.
    assert.equal(metricValue("buffer", r, "1w", false), 40 * GiB);
  });

  it("counts converted bonus at the buffer ratio", () => {
    const tiers = [{ points: 1000, value: GiB }];
    const r = row(
      { upload: 4 * GiB, download: 10 * GiB, bonus_points: 0 },
      { upload: 4 * GiB, download: 10 * GiB, bonus_points: 1000 },
      tiers,
      0.4
    );
    // 1 GiB of upload from bonus is 2.5 GiB of buffer.
    assert.equal(metricValue("buffer", r, "current", true), 2.5 * GiB);
    assert.equal(metricValue("buffer", r, "1w", true), 2.5 * GiB);
  });
});

describe("compareMetric", () => {
  it("sorts high to low or low to high", () => {
    const values = [2, 5, 1];
    assert.deepEqual([...values].sort((a, b) => compareMetric(a, b, "desc")), [5, 2, 1]);
    assert.deepEqual([...values].sort((a, b) => compareMetric(a, b, "asc")), [1, 2, 5]);
  });

  it("puts unknown values last in both directions", () => {
    const values = [null, 3, null, 1];
    assert.deepEqual([...values].sort((a, b) => compareMetric(a, b, "desc")), [3, 1, null, null]);
    assert.deepEqual([...values].sort((a, b) => compareMetric(a, b, "asc")), [1, 3, null, null]);
  });

  it("orders infinite ratios like any other number", () => {
    assert.deepEqual([2, Infinity, 1].sort((a, b) => compareMetric(a, b, "desc")), [Infinity, 2, 1]);
  });
});
