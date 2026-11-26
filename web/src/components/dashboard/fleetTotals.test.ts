import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sumFleet } from "./fleetTotals.ts";
import type { Stats, TrackerWithStats } from "../../types/tracker";

const EMPTY: Stats = { upload: null, download: null, bonus_points: null, seeding: null };

let nextId = 1;
function tws(
  previous: Partial<Stats>,
  current: Partial<Stats>,
  tiers?: { points: number; value: number }[],
  bufferRatio?: number
): TrackerWithStats {
  const id = nextId++;
  const prev = { ...EMPTY, ...previous };
  const cur = { ...EMPTY, ...current };
  const diff = (k: "upload" | "download" | "bonus_points") =>
    cur[k] != null && prev[k] != null ? (cur[k] as number) - (prev[k] as number) : null;
  return {
    tracker: {
      name: `T${id}`,
      url: "",
      slug: `t${id}`,
      join_date: null,
      is_active: true,
      last_sync: new Date(0),
      definition: {
        ...(tiers ? { bonus_conversion: { upload: { tiers } } } : {}),
        ...(bufferRatio != null ? { buffer_ratio: bufferRatio } : {}),
      } as never,
    },
    stats: {
      start: new Date(0),
      end: new Date(0),
      previous: prev,
      current: cur,
      delta: { ...EMPTY, upload: diff("upload"), download: diff("download"), bonus_points: diff("bonus_points") },
    },
    sources: [],
  };
}

describe("sumFleet", () => {
  it("adds up upload, download and buffer with their changes", () => {
    const t = sumFleet([
      tws({ upload: 100, download: 50 }, { upload: 150, download: 60 }),
      tws({ upload: 10, download: 5 }, { upload: 20, download: 5 }),
    ]);
    assert.deepEqual([t.upload, t.download, t.buffer], [170, 65, 105]);
    assert.deepEqual([t.uploadDelta, t.downloadDelta, t.bufferDelta], [60, 10, 50]);
  });

  it("adds up each tracker's buffer at its own buffer ratio", () => {
    const t = sumFleet([
      // 1.0: 100 now, 50 at the start.
      tws({ upload: 100, download: 50 }, { upload: 150, download: 50 }),
      // 0.4: 200 now, 100 at the start.
      tws({ upload: 60, download: 50 }, { upload: 100, download: 50 }, undefined, 0.4),
    ]);
    assert.equal(t.buffer, 300);
    assert.equal(t.bufferDelta, 150);
    // Not the fleet's upload over one ratio less its download.
    assert.notEqual(t.buffer, t.upload - t.download);
  });

  it("counts bonus as buffer at each tracker's buffer ratio", () => {
    const t = sumFleet([
      tws({ upload: 0, download: 0, bonus_points: 0 }, { upload: 0, download: 0, bonus_points: 10 }, [{ points: 1, value: 4 }], 0.4),
    ]);
    // 10 points is 40 of upload, worth 100 of buffer.
    assert.equal(t.bonusBuffer, 100);
    assert.equal(t.bonusBufferDelta, 100);
    assert.equal(t.effectiveBuffer, 100);
  });

  it("works out the fleet ratio now and at the start of the range", () => {
    const t = sumFleet([tws({ upload: 100, download: 100 }, { upload: 300, download: 100 })]);
    assert.equal(t.ratio, 3);
    assert.equal(t.previousRatio, 1);
  });

  it("has no ratio when nothing has been downloaded", () => {
    const t = sumFleet([tws({ upload: 10, download: 0 }, { upload: 20, download: 0 })]);
    assert.equal(t.ratio, null);
    assert.equal(t.previousRatio, null);
  });

  it("counts seed size and seeding changes only where both ends are known", () => {
    const t = sumFleet([
      tws({ seedsize: 100, seeding: 10 }, { seedsize: 150, seeding: 12 }),
      tws({ seedsize: null, seeding: null }, { seedsize: 999, seeding: 50 }),
    ]);
    assert.deepEqual([t.seedsize, t.seeding], [1149, 62]);
    assert.deepEqual([t.seedsizeDelta, t.seedingDelta], [50, 2]);
  });

  it("converts bonus points to buffer with each tracker's own rate", () => {
    const t = sumFleet([
      tws({ upload: 100, download: 0, bonus_points: 10 }, { upload: 100, download: 0, bonus_points: 20 }, [{ points: 1, value: 5 }]),
      tws({ upload: 100, download: 0, bonus_points: 10 }, { upload: 100, download: 0, bonus_points: 500 }),
    ]);
    assert.equal(t.bonusBuffer, 100);
    assert.equal(t.bonusBufferDelta, 50);
    assert.equal(t.effectiveBuffer, 300);
    assert.equal(t.effectiveBufferDelta, 50);
  });

  it("averages seedtime across the trackers that report it", () => {
    const t = sumFleet([
      tws({ average_seedtime: 100 }, { average_seedtime: 200 }),
      tws({ average_seedtime: null }, { average_seedtime: 400 }),
      tws({}, {}),
    ]);
    assert.equal(t.avgSeedtime, 300);
    // Only the first tracker has a starting value.
    assert.equal(t.avgSeedtimeDelta, 100);
  });

  it("has no average seedtime when no tracker reports one", () => {
    const t = sumFleet([tws({}, {})]);
    assert.equal(t.avgSeedtime, null);
    assert.equal(t.avgSeedtimeDelta, null);
  });
});
