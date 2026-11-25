import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rankMovers, splitMovers } from "./movers.ts";
import type { Stats, TrackerWithStats } from "../../types/tracker";

const EMPTY: Stats = { upload: null, download: null, bonus_points: null, seeding: null };

function tws(name: string, previous: Partial<Stats> | null, current: Partial<Stats> = {}): TrackerWithStats {
  const tracker = { name, url: "", slug: name.toLowerCase(), join_date: null, is_active: true, last_sync: new Date(0) };
  if (!previous) return { tracker, stats: null, sources: [] };
  const prev = { ...EMPTY, ...previous };
  const cur = { ...EMPTY, ...current };
  const diff = (k: "upload" | "download" | "bonus_points") =>
    cur[k] != null && prev[k] != null ? (cur[k] as number) - (prev[k] as number) : null;
  return {
    tracker,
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

const names = (m: { tracker: { name: string } }[]) => m.map((x) => x.tracker.name);

describe("rankMovers", () => {
  it("ranks by size of change, falls included", () => {
    const list = [
      tws("Small", { bonus_points: 100 }, { bonus_points: 110 }),
      tws("Spent", { bonus_points: 1000 }, { bonus_points: 200 }),
      tws("Earned", { bonus_points: 0 }, { bonus_points: 500 }),
    ];
    const movers = rankMovers(list, "bonus", 5);
    assert.deepEqual(names(movers), ["Spent", "Earned", "Small"]);
    assert.equal(movers[0].change, -800);
  });

  it("keeps only the first few", () => {
    const list = [1, 2, 3, 4].map((n) => tws(`T${n}`, { upload: 0 }, { upload: n }));
    assert.deepEqual(names(rankMovers(list, "upload", 2)), ["T4", "T3"]);
  });

  it("leaves out trackers with no stats, missing values or no change", () => {
    const list = [
      tws("NoStats", null),
      tws("NoValue", { upload: null }, { upload: 5 }),
      tws("Flat", { upload: 5 }, { upload: 5 }),
      tws("Moved", { upload: 5 }, { upload: 6 }),
    ];
    assert.deepEqual(names(rankMovers(list, "upload", 5)), ["Moved"]);
  });

  it("measures buffer as upload change less download change", () => {
    const list = [tws("A", { upload: 100, download: 50 }, { upload: 130, download: 90 })];
    assert.equal(rankMovers(list, "buffer", 5)[0].change, -10);
  });

  it("measures buffer at the tracker's buffer ratio", () => {
    const t = tws("Lst", { upload: 100, download: 50 }, { upload: 140, download: 60 });
    t.tracker.definition = { buffer_ratio: 0.4 } as never;
    // Up 40 is 100 of buffer at 0.4, less 10 downloaded.
    assert.equal(rankMovers([t], "buffer", 5)[0].change, 90);
  });

  it("counts converted bonus at the buffer ratio", () => {
    const t = tws("Lst", { upload: 100, download: 50, bonus_points: 10 }, { upload: 100, download: 50, bonus_points: 14 });
    t.tracker.definition = { buffer_ratio: 0.4, bonus_conversion: { upload: { tiers: [{ points: 1, value: 10 }] } } } as never;
    // 4 points is 40 of upload, worth 100 of buffer.
    assert.equal(rankMovers([t], "effectiveBuffer", 5)[0].change, 100);
  });

  it("measures ratio as the difference between the two ratios", () => {
    const list = [
      tws("Up", { upload: 100, download: 100 }, { upload: 300, download: 100 }),
      tws("NothingDownloaded", { upload: 100, download: 0 }, { upload: 300, download: 0 }),
    ];
    const movers = rankMovers(list, "ratio", 5);
    assert.deepEqual(names(movers), ["Up"]);
    assert.equal(movers[0].change, 2);
  });

  it("measures buffer plus converted bonus with the tracker's own conversion", () => {
    const withTiers = (t: TrackerWithStats): TrackerWithStats => ({
      ...t,
      tracker: { ...t.tracker, definition: { bonus_conversion: { upload: { tiers: [{ points: 1, value: 10 }] } } } as never },
    });
    const list = [
      // Buffer +20, bonus +5 points at 10 bytes each: +70.
      withTiers(tws("Converts", { upload: 100, download: 50, bonus_points: 10 }, { upload: 120, download: 50, bonus_points: 15 })),
      // No conversion, so only the buffer counts: +30.
      tws("Plain", { upload: 100, download: 50, bonus_points: 10 }, { upload: 130, download: 50, bonus_points: 500 }),
    ];
    const movers = rankMovers(list, "effectiveBuffer", 5);
    assert.deepEqual(names(movers), ["Converts", "Plain"]);
    assert.deepEqual(movers.map((m) => m.change), [70, 30]);
  });

  it("treats a missing starting bonus as unchanged for buffer plus bonus", () => {
    const t = tws("NoStartBonus", { upload: 100, download: 50, bonus_points: null }, { upload: 110, download: 50, bonus_points: 15 });
    t.tracker.definition = { bonus_conversion: { upload: { tiers: [{ points: 1, value: 10 }] } } } as never;
    // Only the +10 of buffer counts; the 15 points are on both sides.
    assert.equal(rankMovers([t], "effectiveBuffer", 5)[0].change, 10);
  });
});

describe("rankMovers values", () => {
  it("gives the value now and the change as a share of the start", () => {
    const [m] = rankMovers([tws("A", { upload: 200, download: 100 }, { upload: 250, download: 100 })], "buffer");
    assert.equal(m.current, 150);
    assert.equal(m.pct, 0.5);
  });

  it("measures the share against the size of a negative start", () => {
    // Buffer from -100 to -50: up 50, half of where it started.
    const [m] = rankMovers([tws("A", { upload: 100, download: 200 }, { upload: 150, download: 200 })], "buffer");
    assert.equal(m.pct, 0.5);
  });

  it("has no share when it started at zero", () => {
    const [m] = rankMovers([tws("A", { bonus_points: 0 }, { bonus_points: 40 })], "bonus");
    assert.equal(m.current, 40);
    assert.equal(m.pct, null);
  });
});

describe("splitMovers", () => {
  it("splits rising from falling, keeping each biggest first", () => {
    const movers = rankMovers(
      [
        tws("Up1", { bonus_points: 0 }, { bonus_points: 5 }),
        tws("Down", { bonus_points: 50 }, { bonus_points: 20 }),
        tws("Up2", { bonus_points: 0 }, { bonus_points: 9 }),
      ],
      "bonus"
    );
    const { rising, falling } = splitMovers(movers);
    assert.deepEqual(names(rising), ["Up2", "Up1"]);
    assert.deepEqual(names(falling), ["Down"]);
  });
});
