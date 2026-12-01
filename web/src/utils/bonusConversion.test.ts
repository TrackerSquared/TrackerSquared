import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    getBestConversionRate,
    calculateReserveBuffer,
    calculateEffectiveBuffer,
    calculateRedeemableBonus,
    planPurchase,
    storeStatus,
    downloadToReopen,
    calculateTokensConversion,
    getNextTierProgress,
} from "./bonusConversion.ts";
import type { BonusConversionTarget } from "../types/tracker.ts";

const GiB = 1073741824;
const TiB = 1099511627776;
// Buffer ratios from the definitions.
const LST_RATIO = 0.4;
const MAM_RATIO = 1.0;
const RF_RATIO = 0.8;

describe("bonusConversion utility engine", () => {
    const mamTarget: BonusConversionTarget = {
        tiers: [{ points: 500, value: 1073741824 }], // 1 GiB
    };

    const lstTarget: BonusConversionTarget = {
        limits: {
            max_buffer: 10995116277760, // 10 TiB
        },
        tiers: [
            { points: 3500, value: 2147483648 }, // 2 GiB (613.5 KB/pt)
            { points: 8500, value: 10737418240 }, // 10 GiB (1.26 MB/pt)
            { points: 15000, value: 26843545600 }, // 25 GiB (1.78 MB/pt)
            { points: 40000, value: 107374182400 }, // 100 GiB (2.68 MB/pt - best)
        ],
    };

    const rfTarget: BonusConversionTarget = {
        limits: {
            ratio_above: 3.0,
            upload_above: 268435456000, // 250 GiB
        },
        tiers: [
            { points: 50, value: 1073741824 }, // 1 GiB
            { points: 25000, value: 1099511627776 }, // 1 TiB
        ],
    };

    const opsTarget: BonusConversionTarget = {
        tiers: [
            { points: 700, value: 1 },
            { points: 3430, value: 5 },
            { points: 6790, value: 10 },
            { points: 33600, value: 50 }, // 672 pts/token - best
        ],
    };

    it("calculates best conversion rate correctly", () => {
        // MAM: 1073741824 / 500 = 2147483.648
        assert.ok(Math.abs(getBestConversionRate(mamTarget) - 2147483.648) < 0.001);

        // LST: 107374182400 / 40000 = 2684354.56
        assert.ok(Math.abs(getBestConversionRate(lstTarget) - 2684354.56) < 0.001);

        // Empty target
        assert.equal(getBestConversionRate(undefined), 0);
    });

    it("calculates theoretical reserve buffer", () => {
        // 1,000 MAM points = 2 GiB
        assert.equal(calculateReserveBuffer(1000, mamTarget), 2147483648);
        assert.equal(calculateReserveBuffer(0, mamTarget), 0);
        assert.equal(calculateReserveBuffer(null, mamTarget), 0);
    });

    describe("storeStatus", () => {
        it("is open under the LST buffer limit, with room as upload", () => {
            const buffer = 8 * TiB;
            const status = storeStatus(lstTarget.limits, LST_RATIO, { buffer });
            assert.equal(status.state, "open");
            // 2 TiB of buffer headroom is 0.8 TiB of upload at 0.4, less a byte
            // so the buffer stays under the limit.
            assert.equal(status.room, Math.ceil(2 * TiB * LST_RATIO) - 1);
            assert.deepEqual(status.gates, [
                { kind: "buffer", buffer, limit: 10 * TiB, room: status.room, blocking: false },
            ]);
        });

        it("is locked at or over the LST buffer limit", () => {
            assert.equal(storeStatus(lstTarget.limits, LST_RATIO, { buffer: 10 * TiB }).state, "locked");
            assert.equal(storeStatus(lstTarget.limits, LST_RATIO, { buffer: 11 * TiB }).state, "locked");
        });

        // A real account: 4.31 TiB more upload than download, which at LST's
        // 0.4 is 11.25 TiB of buffer, over the 10 TiB limit.
        const lstUpload = 5090738836603;
        const lstDownload = 356621872005;

        it("works the LST buffer out from upload and download at the buffer ratio", () => {
            const status = storeStatus(lstTarget.limits, LST_RATIO, { upload: lstUpload, download: lstDownload });
            assert.equal(status.state, "locked");
            const gate = status.gates[0];
            assert.equal(gate.kind, "buffer");
            assert.equal(gate.kind === "buffer" && gate.buffer, Math.round(lstUpload / LST_RATIO) - lstDownload);
            assert.equal(gate.blocking, true);
        });

        it("is locked on Retroflix only when both ratio and upload are over", () => {
            // Ratio 4 but only 100 GiB uploaded: open on upload.
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { upload: 100 * GiB, download: 25 * GiB }).state, "open");
            // 300 GiB uploaded but ratio 2: open on ratio.
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { upload: 300 * GiB, download: 150 * GiB }).state, "open");
            // 300 GiB uploaded at ratio 4: locked.
            const locked = storeStatus(rfTarget.limits, RF_RATIO, { upload: 300 * GiB, download: 75 * GiB });
            assert.equal(locked.state, "locked");
            assert.deepEqual(locked.gates, [
                {
                    kind: "ratio",
                    ratio: 4,
                    upload: 300 * GiB,
                    ratioLimit: 3,
                    uploadLimit: 250 * GiB,
                    // Open again below 250 GiB: ratio 3 at 75 GiB download is only 225 GiB.
                    room: -50 * GiB,
                    blocking: true,
                },
            ]);
        });

        it("has room up to whichever Retroflix limit is higher", () => {
            // Ratio 3 at 500 GiB download is 1500 GiB, above the 250 GiB upload limit.
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { upload: 1300 * GiB, download: 500 * GiB }).room, 200 * GiB);
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { upload: 100 * GiB, download: 25 * GiB }).room, 150 * GiB);
        });

        it("is unknown when the stats a limit needs aren't known", () => {
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { upload: TiB }).state, "unknown");
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO).room, null);
            assert.equal(storeStatus(lstTarget.limits, LST_RATIO, {}).state, "unknown");
        });

        it("is locked when one limit locks it, even if another is unknown", () => {
            const limits = { max_buffer: 10 * TiB, ratio_above: 3, upload_above: 250 * GiB };
            const status = storeStatus(limits, LST_RATIO, { buffer: 11 * TiB, upload: TiB });
            assert.equal(status.state, "locked");
            assert.equal(status.room, null);
        });

        it("is unlimited with no limits, whatever the stats", () => {
            assert.deepEqual(storeStatus(undefined, MAM_RATIO), { state: "unlimited", room: Infinity, gates: [] });
            assert.equal(storeStatus({}, MAM_RATIO, { upload: null }).state, "unlimited");
        });
    });

    describe("downloadToReopen", () => {
        it("is 0 while the store is open, or with no limits", () => {
            assert.equal(downloadToReopen(lstTarget.limits, LST_RATIO, { buffer: 8 * TiB }), 0);
            assert.equal(downloadToReopen(undefined, MAM_RATIO), 0);
        });

        it("is the LST buffer over the limit, plus a byte to get under it", () => {
            const buffer = 11 * TiB;
            const needed = downloadToReopen(lstTarget.limits, LST_RATIO, { buffer });
            assert.equal(needed, TiB + 1);
            assert.equal(storeStatus(lstTarget.limits, LST_RATIO, { buffer: buffer - (needed ?? 0) }).state, "open");
        });

        it("brings the Retroflix ratio back to the limit", () => {
            // 300 GiB at ratio 4: 100 GiB of download brings it to 3.
            const stats = { upload: 300 * GiB, download: 75 * GiB };
            const needed = downloadToReopen(rfTarget.limits, RF_RATIO, stats);
            assert.equal(needed, 25 * GiB);
            assert.equal(storeStatus(rfTarget.limits, RF_RATIO, { ...stats, download: stats.download + (needed ?? 0) }).state, "open");
        });

        it("is unknown when the stats a limit needs aren't known", () => {
            assert.equal(downloadToReopen(rfTarget.limits, RF_RATIO, { upload: TiB }), null);
            assert.equal(downloadToReopen(lstTarget.limits, LST_RATIO), null);
        });
    });

    describe("effective buffer ignores the store's limits", () => {
        it("adds the points over the LST limit", () => {
            // 40,000 points buy 100 GiB of upload, worth 250 GiB of buffer at 0.4.
            assert.equal(calculateEffectiveBuffer(8 * TiB, 40000, lstTarget, LST_RATIO), 8 * TiB + 250 * GiB);
            assert.equal(calculateEffectiveBuffer(11 * TiB, 40000, lstTarget, LST_RATIO), 11 * TiB + 250 * GiB);
            assert.equal(calculateEffectiveBuffer(9.9 * TiB, 40000, lstTarget, LST_RATIO), 9.9 * TiB + 250 * GiB);
        });

        it("adds bonus at 1:1 when the buffer ratio is 1.0", () => {
            assert.equal(calculateEffectiveBuffer(5 * GiB, 1000, mamTarget, MAM_RATIO), 7 * GiB);
        });

        it("adds the points while the Retroflix store is locked", () => {
            // 1,000 points buy 20 GiB of upload at the best rate, 25 GiB of buffer at 0.8.
            const realBuffer = Math.round((300 * GiB) / RF_RATIO) - 75 * GiB;
            assert.equal(
                calculateEffectiveBuffer(realBuffer, 1000, rfTarget, RF_RATIO),
                realBuffer + Math.round(calculateReserveBuffer(1000, rfTarget) / RF_RATIO)
            );
        });
    });

    describe("planPurchase and calculateRedeemableBonus", () => {
        const steps = (plan: ReturnType<typeof planPurchase>) => plan?.steps.map((s) => [s.tier.value, s.count]);

        it("buys the best rate first, then smaller tiers with what's left", () => {
            // MAM: 1,200 points -> 2x 500 = 2 GiB.
            assert.equal(calculateRedeemableBonus(1200, mamTarget, MAM_RATIO), 2 * GiB);

            // LST: 45,000 points -> 1x 100 GiB, then 5,000 left buys 1x 2 GiB.
            const plan = planPurchase(45000, lstTarget, LST_RATIO, { buffer: 1000 });
            assert.deepEqual(steps(plan), [
                [100 * GiB, 1],
                [2 * GiB, 1],
            ]);
            assert.equal(plan?.upload, 102 * GiB);
            assert.equal(plan?.pointsSpent, 43500);
            assert.equal(plan?.pointsLeft, 1500);
            assert.equal(plan?.locksAfter, false);
        });

        it("lets the last purchase go past the buffer limit, then stops", () => {
            // About 4 GiB of upload room: one 100 GiB purchase is allowed, and
            // it locks the store, so the 2 GiB one can't follow.
            const plan = planPurchase(45000, lstTarget, LST_RATIO, { buffer: 10 * TiB - 10 * GiB });
            assert.deepEqual(steps(plan), [[100 * GiB, 1]]);
            assert.equal(plan?.locksAfter, true);
        });

        it("allows a final 100 GiB purchase just under the buffer limit", () => {
            assert.equal(calculateRedeemableBonus(40000, lstTarget, LST_RATIO, { buffer: 10 * TiB - GiB }), 100 * GiB);
        });

        it("works the limit out from upload and download when no buffer is given", () => {
            // 1 TiB of upload and nothing downloaded is 2.5 TiB of buffer at 0.4,
            // nowhere near the limit, so everything affordable can be bought.
            assert.equal(calculateRedeemableBonus(45000, lstTarget, LST_RATIO, { upload: TiB, download: 0 }), 102 * GiB);
        });

        // Retroflix: more than 250 GiB uploaded, so only the ratio keeps the store open.
        const rfDownload = 500 * GiB;

        it("buys 1 TiB first even when it locks the store", () => {
            // Ratio 2.6: 200 GiB of room under ratio 3. 1 TiB has the best rate
            // and is allowed, and after it the store is locked.
            const plan = planPurchase(184000, rfTarget, RF_RATIO, { upload: 1300 * GiB, download: rfDownload });
            assert.deepEqual(steps(plan), [[TiB, 1]]);
            assert.equal(plan?.locksAfter, true);
        });

        it("plans a real Retroflix account at ratio 2.63", () => {
            // 30 Nov: 177.49 GiB of room under ratio 3.
            const plan = planPurchase(207190.4, rfTarget, RF_RATIO, { upload: 1338355533135, download: 509644100247 });
            assert.deepEqual(steps(plan), [[TiB, 1]]);
            assert.equal(plan?.upload, TiB);
            assert.equal(plan?.pointsSpent, 25000);
            assert.ok(Math.abs((plan?.pointsLeft ?? 0) - (207190.4 - 25000)) < 1e-6);
        });

        it("plans nothing while the store is locked", () => {
            const plan = planPurchase(184000, rfTarget, RF_RATIO, { upload: 2 * TiB, download: 500 * GiB });
            assert.deepEqual(plan, { steps: [], upload: 0, pointsSpent: 0, pointsLeft: 184000, locksAfter: false });
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO, { upload: 2 * TiB, download: 500 * GiB }), 0);
        });

        it("keeps buying smaller tiers while the ratio is still under the limit", () => {
            // Ratio 0.5 with 5 TiB of download: room for 12.5 TiB more upload, so
            // the 1 TiB tier is limited by points (2x), then 1 GiB purchases
            // spend the rest.
            const plan = planPurchase(50500, rfTarget, RF_RATIO, { upload: 2.5 * TiB, download: 5 * TiB });
            assert.deepEqual(steps(plan), [
                [TiB, 2],
                [GiB, 10],
            ]);
            assert.equal(plan?.locksAfter, false);
        });

        it("lets the last small purchase cross the ratio limit", () => {
            // 2.5 GiB of room under ratio 3: purchases at +0, +1 and +2 GiB are
            // checked while still at or under it, so 3 GiB is bought.
            const plan = planPurchase(1000, rfTarget, RF_RATIO, { upload: 3 * rfDownload - 2.5 * GiB, download: rfDownload });
            assert.deepEqual(steps(plan), [[GiB, 3]]);
            assert.equal(plan?.locksAfter, true);
        });

        it("keeps the store open on upload alone while it is under the upload limit", () => {
            // Ratio 4 but only 100 GiB uploaded: open until upload passes 250 GiB.
            // 150 GiB of room means purchases at 100..250 GiB, 151 of them.
            assert.equal(calculateRedeemableBonus(200 * 50, rfTarget, RF_RATIO, { upload: 100 * GiB, download: 25 * GiB }), 151 * GiB);
        });

        it("buys the larger tier when rates are equal", () => {
            const target: BonusConversionTarget = {
                tiers: [
                    { points: 50, value: GiB },
                    { points: 500, value: 10 * GiB },
                ],
            };
            assert.deepEqual(steps(planPurchase(1050, target, MAM_RATIO)), [
                [10 * GiB, 2],
                [GiB, 1],
            ]);
        });

        it("is unknown when the store has limits but the stats they need aren't known", () => {
            assert.equal(planPurchase(184000, rfTarget, RF_RATIO, { upload: null, download: null }), null);
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO, { upload: TiB }), null);
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO), null);
            assert.equal(calculateRedeemableBonus(45000, lstTarget, LST_RATIO, {}), null);
        });

        it("is nothing to redeem with no points, even when the store's state is unknown", () => {
            assert.equal(calculateRedeemableBonus(0, rfTarget, RF_RATIO), 0);
            assert.equal(calculateRedeemableBonus(null, rfTarget, RF_RATIO), 0);
        });

        it("doesn't need stats when the store has no limits", () => {
            assert.equal(calculateRedeemableBonus(1000, mamTarget, MAM_RATIO, { upload: null, download: null }), 2 * GiB);
        });

        it("plans a large balance with a lot of room quickly", () => {
            // The real Retroflix tiers, 1M points and 3 TiB downloaded.
            const target: BonusConversionTarget = {
                limits: rfTarget.limits,
                tiers: [
                    [50, 1],
                    [250, 5],
                    [500, 10],
                    [2000, 50],
                    [6000, 200],
                    [25000, 1024],
                ].map(([points, gib]) => ({ points, value: gib * GiB })),
            };
            const start = performance.now();
            for (let i = 0; i < 1000; i++) {
                planPurchase(1_000_000 + i, target, RF_RATIO, { upload: 100 * GiB, download: 3 * TiB });
            }
            assert.ok(performance.now() - start < 50);
        });
    });

    describe("effective buffer is potential", () => {
        it("counts leftover points that don't reach the smallest tier", () => {
            // 1,200 MAM points are worth 2.34 GiB at the best rate.
            assert.equal(calculateEffectiveBuffer(5 * GiB, 1200, mamTarget, MAM_RATIO), 5 * GiB + calculateReserveBuffer(1200, mamTarget));
        });

        it("is null when the real buffer isn't known", () => {
            assert.equal(calculateEffectiveBuffer(null, 1000, mamTarget, MAM_RATIO), null);
        });

        it("is the real buffer when there are no points or no conversion", () => {
            assert.equal(calculateEffectiveBuffer(5 * GiB, null, mamTarget, MAM_RATIO), 5 * GiB);
            assert.equal(calculateEffectiveBuffer(5 * GiB, 1000, undefined, MAM_RATIO), 5 * GiB);
        });
    });

    describe("tokens conversion (OPS)", () => {
        it("calculates OPS tokens correctly", () => {
            // 700 points = 1 token
            const res1 = calculateTokensConversion(700, opsTarget);
            assert.equal(res1.currentTokens, 1);

            // 35,000 points -> 1x 33,600 (50 tokens) + 2x 700 (2 tokens) = 52 tokens
            const res2 = calculateTokensConversion(35000, opsTarget);
            assert.equal(res2.currentTokens, 52);
        });
    });

    describe("getNextTierProgress", () => {
        it("calculates progress to next tier", () => {
            // LST tiers: 3500, 8500, 15000, 40000
            // User has 5,000 points: currentTier is 3,500, nextTier is 8,500
            const prog = getNextTierProgress(5000, lstTarget);
            assert.ok(prog !== null);
            assert.equal(prog?.nextTier.points, 8500);
            assert.equal(prog?.neededPoints, 3500);
            // span is 8500 - 3500 = 5000; progress is 5000 - 3500 = 1500 -> 30%
            assert.equal(prog?.progressPct, 30);
        });
    });
});
