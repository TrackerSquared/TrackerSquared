import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateHeadToHead, calculatePortfolioShares, calculateRatioSafety } from "./analyticsEngine.ts";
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
  it("always reports the buffer ratio and buffer, with no required ratio", () => {
    const [s] = calculateRatioSafety([tws("lst", { upload: 100 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(s.bufferRatio, 0.4);
    assert.equal(s.requiredRatio, null);
    // 100 / 0.4 - 100.
    assert.equal(s.bufferBytes, 150 * GiB);
    assert.equal(s.requiredHeadroomBytes, null);
    assert.equal(s.riskTier, "good");
  });

  it("keeps the buffer ratio alongside a required ratio", () => {
    const [s] = calculateRatioSafety([
      tws("red", { upload: 100 * GiB, download: 100 * GiB, required_ratio: 0.5 }, { buffer_ratio: 0.65 }),
    ]);
    assert.equal(s.bufferRatio, 0.65);
    assert.equal(s.requiredRatio, 0.5);
    // 100 / 0.5 - 100.
    assert.equal(s.requiredHeadroomBytes, 100 * GiB);
    assert.equal(s.bufferBytes, Math.round((100 * GiB) / 0.65) - 100 * GiB);
  });

  it("is critical below the buffer ratio when there's no required ratio", () => {
    const [s] = calculateRatioSafety([tws("lst", { upload: 30 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(s.riskTier, "critical");
  });

  it("is critical below the required ratio", () => {
    const [s] = calculateRatioSafety([
      tws("red", { upload: 55 * GiB, download: 100 * GiB, required_ratio: 0.6 }, { buffer_ratio: 0.4 }),
    ]);
    assert.equal(s.riskTier, "critical");
  });

  it("watches between the required ratio and a higher buffer ratio", () => {
    const [s] = calculateRatioSafety([
      tws("red", { upload: 62 * GiB, download: 100 * GiB, required_ratio: 0.6 }, { buffer_ratio: 0.65 }),
    ]);
    assert.equal(s.riskTier, "watch");
  });

  it("watches within 10% above the highest line", () => {
    // 0.43 on a 0.4 site is under 0.44.
    const [near] = calculateRatioSafety([tws("lst", { upload: 43 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(near.riskTier, "watch");
    // 0.45 is clear.
    const [clear] = calculateRatioSafety([tws("lst", { upload: 45 * GiB, download: 100 * GiB }, { buffer_ratio: 0.4 })]);
    assert.equal(clear.riskTier, "good");
  });

  it("still uses the buffer ratio when the required ratio is 0", () => {
    const [s] = calculateRatioSafety([
      tws("red", { upload: 30 * GiB, download: 100 * GiB, required_ratio: 0 }, { buffer_ratio: 0.65 }),
    ]);
    assert.equal(s.requiredHeadroomBytes, null);
    // Not below the required ratio, but well below the buffer ratio.
    assert.equal(s.riskTier, "watch");
  });

  it("works at 1.0 without a buffer ratio", () => {
    const [s] = calculateRatioSafety([tws("t", { upload: 90 * GiB, download: 100 * GiB })]);
    assert.equal(s.bufferRatio, 1);
    assert.equal(s.riskTier, "critical");
  });

  it("is good with nothing downloaded", () => {
    const [s] = calculateRatioSafety([tws("t", { upload: 0, download: 0 })]);
    assert.equal(s.riskTier, "good");
  });

  it("works out the bonus reserve against the store limit at the buffer ratio", () => {
    const definition = {
      buffer_ratio: 0.4,
      bonus_conversion: { upload: { limits: { max_buffer: 10 * 1024 * GiB }, tiers: [{ points: 1, value: GiB }] } },
    };
    // 5 TiB up is 12.5 TiB of buffer at 0.4: over the 10 TiB limit, so nothing can be bought.
    const [s] = calculateRatioSafety([tws("lst", { upload: 5 * 1024 * GiB, download: 0, bonus_points: 100 }, definition)]);
    assert.equal(s.bonusReserveBytes, 0);
  });
});

describe("calculatePortfolioShares bonus buffer", () => {
  // 1 point buys 1 GiB, so 100 points earned is 100 GiB of upload.
  const tiers = [{ points: 1, value: GiB }];

  function earned(current: Partial<Stats>, definition: object): number | null {
    const t = tws("t", current, { buffer_ratio: 1, ...definition });
    t.stats!.delta = { ...EMPTY, bonus_points: 100 };
    const { items } = calculatePortfolioShares([t], "bonus_points_buffer");
    return items[0]?.value ?? null;
  }

  it("counts all the points earned when the store has no limits", () => {
    assert.equal(earned({}, { bonus_conversion: { upload: { tiers } } }), 100 * GiB);
  });

  it("caps the points earned at the store's room", () => {
    // 40 GiB of buffer under the limit at 1.0.
    const limits = { max_buffer: 1000 * GiB };
    assert.equal(
      earned({ upload: 960 * GiB, download: 0 }, { bonus_conversion: { upload: { limits, tiers } } }),
      40 * GiB - 1
    );
  });

  it("caps at the ratio gate's room too", () => {
    // Ratio 3 at 100 GiB download is 300 GiB: 50 GiB of room.
    const limits = { ratio_above: 3, upload_above: 10 * GiB };
    assert.equal(
      earned({ upload: 250 * GiB, download: 100 * GiB }, { bonus_conversion: { upload: { limits, tiers } } }),
      50 * GiB
    );
  });

  it("is nothing while the store is locked", () => {
    const limits = { max_buffer: 1000 * GiB };
    assert.equal(earned({ upload: 2000 * GiB, download: 0 }, { bonus_conversion: { upload: { limits, tiers } } }), 0);
  });

  it("is unreported when the store's state isn't known", () => {
    const limits = { ratio_above: 3, upload_above: 10 * GiB };
    assert.equal(earned({ upload: 250 * GiB }, { bonus_conversion: { upload: { limits, tiers } } }), null);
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
