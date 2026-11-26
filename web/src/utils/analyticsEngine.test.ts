import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateHeadToHead, calculateRatioSafety } from "./analyticsEngine.ts";
import type { Stats, TrackerWithStats } from "../types/tracker";

const EMPTY: Stats = { upload: null, download: null, bonus_points: null, seeding: null };
const GiB = 1024 ** 3;

function tws(slug: string, current: Partial<Stats>, definition: object = {}): TrackerWithStats {
  const cur = { ...EMPTY, ...current };
  return {
    tracker: {
      name: slug.toUpperCase(),
      url: "",
      slug,
      join_date: null,
      is_active: true,
      last_sync: new Date(),
      definition: definition as never,
    },
    stats: { start: new Date(0), end: new Date(0), previous: cur, current: cur, delta: { ...EMPTY } },
    sources: [],
  };
}

describe("calculateRatioSafety", () => {
  it("uses the buffer ratio as the danger line when the tracker reports no required ratio", () => {
    // Ratio 1.0 on a 0.4 site: healthy, where an assumed 1.0 would call it critical.
    const [s] = calculateRatioSafety([tws("lst", { upload: 100 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(s.requiredRatio, 0.4);
    assert.equal(s.ratioSource, "definition");
    assert.equal(s.riskTier, "fortified");
    // 100 / 0.4 - 100.
    assert.equal(s.bufferToDangerBytes, 150 * GiB);
  });

  it("names the buffer ratio when below it", () => {
    const [s] = calculateRatioSafety([tws("lst", { upload: 30 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(s.riskTier, "critical");
    assert.equal(s.riskTierLabel, "Critical: Below Buffer Ratio (0.40)");
  });

  it("prefers the tracker's required ratio over the buffer ratio", () => {
    const [s] = calculateRatioSafety([
      // 0.7 is above the 0.65 buffer ratio but only 0.1 over the required 0.6.
      tws("red", { upload: 70 * GiB, download: 100 * GiB, required_ratio: 0.6 }, { buffer_ratio: 0.65 }),
    ]);
    assert.equal(s.requiredRatio, 0.6);
    assert.equal(s.ratioSource, "tracker");
    assert.equal(s.riskTier, "critical");
    assert.equal(s.riskTierLabel, "Critical: Safety Margin < 0.20");
  });

  it("watches on margin alone, not a fixed ratio", () => {
    // 0.75 on a 0.4 site is a 0.35 margin: watch, whatever the ratio is.
    const [watch] = calculateRatioSafety([tws("lst", { upload: 75 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(watch.riskTier, "watch");
    // 1.05 on a 0.4 site is well clear.
    const [clear] = calculateRatioSafety([tws("lst", { upload: 105 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(clear.riskTier, "fortified");
  });

  it("works at 1.0 without a buffer ratio", () => {
    const [s] = calculateRatioSafety([tws("t", { upload: 90 * GiB, download: 100 * GiB })]);
    assert.equal(s.requiredRatio, 1);
    assert.equal(s.riskTierLabel, "Critical: Below Buffer Ratio (1.00)");
  });

  it("works out the bonus reserve against the store limit at the buffer ratio", () => {
    const definition = {
      buffer_ratio: 0.4,
      bonus_conversion: { upload: { limits: { max_buffer: 10 * 1024 * GiB }, tiers: [{ points: 1, value: GiB }] } },
    };
    // 5 TiB up is 12.5 TiB of buffer at 0.4: over the 10 TiB limit, so nothing can be bought.
    const [s] = calculateRatioSafety([tws("lst", { upload: 5 * 1024 * GiB, download: 0, bonus_points: 100 }, definition)]);
    assert.equal(s.emergencyBPReserveBytes, 0);
  });
});

describe("calculateHeadToHead", () => {
  it("compares buffer at each tracker's own buffer ratio", () => {
    const lst = tws("lst", { upload: 40 * GiB, download: 60 * GiB }, { buffer_ratio: 0.4 });
    const mam = tws("mam", { upload: 70 * GiB, download: 60 * GiB }, { buffer_ratio: 1 });
    const buffer = calculateHeadToHead(lst, mam).find((m) => m.key === "buffer");
    // LST 40 GiB, MAM 10 GiB.
    assert.ok(buffer);
    assert.equal(buffer.valA, 40 * GiB);
    assert.equal(buffer.valB, 10 * GiB);
    assert.equal(buffer.winner, "A");
  });
});
