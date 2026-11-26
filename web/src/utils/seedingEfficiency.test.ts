import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateSeedingEfficiency } from "./seedingEfficiency.ts";
import type { Stats, TrackerWithStats } from "../types/tracker";

const EMPTY: Stats = { upload: null, download: null, bonus_points: null, seeding: null };
const GiB = 1024 ** 3;
const DAY = 24 * 60 * 60 * 1000;

// One tracker over a week, seeding 1 TiB, with the deltas given.
function tws(delta: Partial<Stats>, definition: object): TrackerWithStats {
  const seedsize = 1024 * GiB;
  return {
    tracker: { name: "T", url: "", slug: "t", join_date: null, is_active: true, last_sync: new Date(0), definition: definition as never },
    stats: {
      start: new Date(0),
      end: new Date(7 * DAY),
      previous: { ...EMPTY, seedsize },
      current: { ...EMPTY, seedsize },
      delta: { ...EMPTY, ...delta },
    },
    sources: [],
  };
}

describe("calculateSeedingEfficiency buffer gained", () => {
  it("counts upload as buffer at the tracker's buffer ratio", () => {
    const [m] = calculateSeedingEfficiency([tws({ upload: 40 * GiB, download: 10 * GiB }, { buffer_ratio: 0.4 })], {
      combineBonusAndBuffer: true,
    }).metrics;
    assert.equal(m.bufferGained, 100 * GiB);
    assert.equal(m.netBuffer, 90 * GiB);
    // The rate the grade uses stays in upload.
    // 40 GiB per TiB seeded over 7 days.
    assert.ok(m.uploadRate != null && Math.abs(m.uploadRate - (40 * GiB) / 7) < 1);
  });

  it("adds bonus upload before scaling, and shows the bonus as upload", () => {
    const definition = { buffer_ratio: 0.4, bonus_conversion: { upload: { tiers: [{ points: 1, value: GiB }] } } };
    const [m] = calculateSeedingEfficiency([tws({ upload: 20 * GiB, download: 0, bonus_points: 20 }, definition)], {
      combineBonusAndBuffer: true,
    }).metrics;
    assert.equal(m.bonusUpload, 20 * GiB);
    assert.equal(m.bufferGained, 100 * GiB);
  });

  it("leaves bonus out of buffer gained when it isn't combined", () => {
    const definition = { buffer_ratio: 0.4, bonus_conversion: { upload: { tiers: [{ points: 1, value: GiB }] } } };
    const [m] = calculateSeedingEfficiency([tws({ upload: 20 * GiB, download: 0, bonus_points: 20 }, definition)], {
      combineBonusAndBuffer: false,
    }).metrics;
    assert.equal(m.bufferGained, 50 * GiB);
  });

  it("gives buffer gained per TiB seeded per day, apart from the rate the grade uses", () => {
    const [m] = calculateSeedingEfficiency([tws({ upload: 40 * GiB, download: 0 }, { buffer_ratio: 0.4 })], {
      combineBonusAndBuffer: true,
    }).metrics;
    // 100 GiB of buffer per TiB over 7 days; the grade's rate stays at 40 GiB of upload.
    assert.ok(m.bufferRate != null && Math.abs(m.bufferRate - (100 * GiB) / 7) < 1);
    assert.ok(m.rate != null && Math.abs(m.rate - (40 * GiB) / 7) < 1);
  });

  it("ranks by the upload rate but awards top buffer by the buffer rate", () => {
    const lst = tws({ upload: 40 * GiB, download: 0 }, { buffer_ratio: 0.4 });
    const mam = tws({ upload: 60 * GiB, download: 0 }, { buffer_ratio: 1 });
    lst.tracker = { ...lst.tracker, name: "LST", slug: "lst" };
    mam.tracker = { ...mam.tracker, name: "MAM", slug: "mam" };
    const { metrics } = calculateSeedingEfficiency([lst, mam], { combineBonusAndBuffer: true });
    const byName = (n: string) => metrics.find((m) => m.tracker.name === n)!;
    // MAM uploads more; LST's 40 GiB is 100 GiB of buffer to MAM's 60.
    assert.equal(byName("MAM").rank, 1);
    assert.equal(byName("LST").rank, 2);
    assert.ok(byName("LST").badges.some((b) => b.kind === "top_buffer"));
    assert.ok(!byName("MAM").badges.some((b) => b.kind === "top_buffer"));
  });

  it("is upload gained at a 1.0 buffer ratio", () => {
    const [m] = calculateSeedingEfficiency([tws({ upload: 40 * GiB, download: 10 * GiB }, {})], {
      combineBonusAndBuffer: true,
    }).metrics;
    assert.equal(m.bufferGained, 40 * GiB);
  });
});
