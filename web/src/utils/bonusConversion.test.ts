import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    getBestConversionRate,
    calculateReserveBuffer,
    checkExchangeLimits,
    calculateEffectiveBuffer,
    calculateRedeemableBonus,
    bestPurchase,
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

    describe("limits and effective buffer", () => {
        it("evaluates LST 10 TiB limit headroom and capping", () => {
            const max = 10995116277760; // 10 TiB
            const currentBuffer = 8796093022208; // 8 TiB
            const check = checkExchangeLimits({ buffer: currentBuffer }, lstTarget.limits, LST_RATIO);

            assert.equal(check.isBufferCapped, false);
            assert.equal(check.isBlocked, false);
            assert.equal(check.bufferHeadroom, max - currentBuffer);

            // 40,000 points buy 100 GiB of upload, worth 250 GiB of buffer at 0.4.
            const effective = calculateEffectiveBuffer(currentBuffer, 40000, lstTarget, LST_RATIO);
            assert.equal(effective, currentBuffer + 250 * GiB);

            // When buffer is at 11 TiB (over limit)
            const overBuffer = 12094627905536; // 11 TiB
            const overCheck = checkExchangeLimits({ buffer: overBuffer }, lstTarget.limits, LST_RATIO);
            assert.equal(overCheck.isBufferCapped, true);
            assert.equal(overCheck.isBlocked, true);
            assert.equal(overCheck.bufferHeadroom, 0);
            assert.equal(overCheck.bufferOverAmount, overBuffer - max);

            // Effective buffer is potential, so the points still count over the limit.
            const effectiveOver = calculateEffectiveBuffer(overBuffer, 40000, lstTarget, LST_RATIO);
            assert.equal(effectiveOver, overBuffer + 250 * GiB);
        });

        // A real account: 4.31 TiB more upload than download, which at LST's
        // 0.4 is 11.25 TiB of buffer, over the 10 TiB limit.
        const lstUpload = 5090738836603;
        const lstDownload = 356621872005;
        const lstBuffer = Math.round(lstUpload / LST_RATIO) - lstDownload;

        it("works the LST limit out from upload and download at the buffer ratio", () => {
            const check = checkExchangeLimits({ upload: lstUpload, download: lstDownload }, lstTarget.limits, LST_RATIO);
            assert.equal(check.isBufferCapped, true);
            assert.equal(check.isBlocked, true);
            assert.equal(check.bufferHeadroom, 0);
            assert.equal(check.bufferOverAmount, lstBuffer - 10 * TiB);
            assert.ok(Math.abs((check.bufferOverAmount ?? 0) / TiB - 1.2507) < 0.001);
        });

        it("doesn't cap effective buffer at the limit", () => {
            // 9.9 TiB of buffer plus 250 GiB from bonus goes past 10 TiB.
            const buffer = 9.9 * TiB;
            assert.equal(calculateEffectiveBuffer(buffer, 40000, lstTarget, LST_RATIO), buffer + 250 * GiB);
        });

        it("adds bonus at 1:1 when the buffer ratio is 1.0", () => {
            assert.equal(calculateEffectiveBuffer(5 * GiB, 1000, mamTarget, MAM_RATIO), 7 * GiB);
        });

        it("evaluates Retroflix ratio + upload compound limit", () => {
            // Case 1: ratio 4.0 but upload only 100 GiB -> Eligible
            const check1 = checkExchangeLimits(
                { upload: 107374182400, download: 26843545600 },
                rfTarget.limits,
                RF_RATIO
            );
            assert.equal(check1.isRatioBlocked, false);
            assert.equal(check1.isBlocked, false);

            // Case 2: upload 300 GiB but ratio 2.0 -> Eligible
            const check2 = checkExchangeLimits(
                { upload: 322122547200, download: 161061273600 },
                rfTarget.limits,
                RF_RATIO
            );
            assert.equal(check2.isRatioBlocked, false);
            assert.equal(check2.isBlocked, false);

            // Case 3: upload 300 GiB AND ratio 4.0 -> Blocked!
            const check3 = checkExchangeLimits(
                { upload: 322122547200, download: 80530636800 },
                rfTarget.limits,
                RF_RATIO
            );
            assert.equal(check3.isRatioBlocked, true);
            assert.equal(check3.isBlocked, true);
            assert.equal(check3.reason, "Ineligible: Ratio > 3 and Upload > 250.00 GiB");

            // Effective buffer is potential, so it adds the points while blocked:
            // 1,000 points buy 20 GiB of upload at the best rate, 25 GiB of buffer at 0.8.
            const realBuffer = Math.round(322122547200 / RF_RATIO) - 80530636800;
            const effective = calculateEffectiveBuffer(realBuffer, 1000, rfTarget, RF_RATIO);
            assert.equal(effective, realBuffer + Math.round(calculateReserveBuffer(1000, rfTarget) / RF_RATIO));
        });
    });

    describe("calculateRedeemableBonus", () => {
        it("calculates liquid buffer affordable right now", () => {
            // MAM: 1,200 points -> 2x 500 = 1,000 points = 2 GiB
            assert.equal(calculateRedeemableBonus(1200, mamTarget, MAM_RATIO), 2 * 1073741824);

            // LST: 45,000 points -> 1x 40,000 (100 GiB) + 1x 3,500 (2 GiB) = 102 GiB
            assert.equal(
                calculateRedeemableBonus(45000, lstTarget, LST_RATIO, { buffer: 1000 }),
                107374182400 + 2147483648
            );

            // When buffer is over 10 TiB on LST -> Redeemable is 0
            assert.equal(
                calculateRedeemableBonus(45000, lstTarget, LST_RATIO, { buffer: 12000000000000 }),
                0
            );
        });

        it("fills the buffer headroom, then lets the last purchase go past the limit", () => {
            // 10 GiB of buffer headroom is under 4 GiB of upload at 0.4: one 2 GiB
            // purchase fits, then the store is still open for a 100 GiB one.
            const buffer = 10 * TiB - 10 * GiB;
            assert.equal(calculateRedeemableBonus(45000, lstTarget, LST_RATIO, { buffer }), 102 * GiB);
        });

        it("allows a final 100 GiB purchase just under the buffer limit", () => {
            const buffer = 10 * TiB - GiB;
            assert.equal(calculateRedeemableBonus(40000, lstTarget, LST_RATIO, { buffer }), 100 * GiB);
        });

        it("fills the room with the tiers that fit it best, not largest first", () => {
            // About 30 GiB of upload room under the limit. With 65,500 points the
            // 100 GiB tier goes last, leaving 25,500 for the room: 3 x 10 GiB fills
            // it, where 25 GiB first would only reach 25 + 2 + 2.
            const buffer = 10 * TiB - 75 * GiB - 3;
            assert.equal(calculateRedeemableBonus(65500, lstTarget, LST_RATIO, { buffer }), 130 * GiB);
        });

        it("works the limit out from upload and download when no buffer is given", () => {
            // 1 TiB of upload and nothing downloaded is 2.5 TiB of buffer at 0.4,
            // nowhere near the limit, so everything affordable can be bought.
            assert.equal(
                calculateRedeemableBonus(45000, lstTarget, LST_RATIO, { upload: TiB, download: 0 }),
                107374182400 + 2147483648
            );
        });

        // Retroflix: more than 250 GiB uploaded, so only the ratio keeps the store open.
        const rfDownload = 500 * GiB;

        it("buys small tiers up to the ratio limit, then a 1 TiB one last", () => {
            // Ratio 2.6: 200 GiB of room under ratio 3, filled with 1 GiB purchases,
            // and the store is still open for a 1 TiB one.
            const upload = 1300 * GiB;
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO, { upload, download: rfDownload }), TiB + 200 * GiB);
        });

        it("plans a real Retroflix account at ratio 2.63", () => {
            // 30 Nov: 177.49 GiB of room under ratio 3.
            const plan = bestPurchase(207190.4, rfTarget, RF_RATIO, { upload: 1338355533135, download: 509644100247 });
            assert.deepEqual(plan?.steps.map((s) => [s.tier.value, s.count]), [
                [GiB, 177],
                [TiB, 1],
            ]);
            assert.equal(plan?.upload, TiB + 177 * GiB);
            assert.equal(plan?.pointsSpent, 177 * 50 + 25000);
            assert.ok(Math.abs((plan?.pointsLeft ?? 0) - (207190.4 - 33850)) < 1e-6);
        });

        it("spends the points on a 1 TiB purchase last when they can't fill the room as well", () => {
            // 1 GiB of room: 1 GiB then 1 GiB is 2 GiB, but 1 TiB on its own is more.
            const upload = 3 * rfDownload - GiB;
            assert.equal(calculateRedeemableBonus(25040, rfTarget, RF_RATIO, { upload, download: rfDownload }), TiB);
        });

        it("plans nothing while the store is locked", () => {
            const plan = bestPurchase(184000, rfTarget, RF_RATIO, { upload: 2 * TiB, download: 500 * GiB });
            assert.deepEqual(plan, { steps: [], upload: 0, pointsSpent: 0, pointsLeft: 184000 });
        });

        it("keeps buying smaller tiers while the ratio is still under the limit", () => {
            // Ratio 0.5 with 5 TiB of download: room for 12.5 TiB more upload
            // before the ratio passes 3, so the 1 TiB tier is limited by
            // points (2x), then 1 GiB purchases fill the rest of the points.
            const download = 5 * TiB;
            const upload = 2.5 * TiB;
            assert.equal(
                calculateRedeemableBonus(50000 + 500, rfTarget, RF_RATIO, { upload, download }),
                2 * TiB + 10 * GiB
            );
        });

        it("lets the last small purchase cross the ratio limit", () => {
            // 2.5 GiB of room under ratio 3: purchases at +0, +1 and +2 GiB are
            // checked while still at or under it, so 3 GiB is bought.
            const upload = 3 * rfDownload - 2.5 * GiB;
            assert.equal(calculateRedeemableBonus(1000, rfTarget, RF_RATIO, { upload, download: rfDownload }), 3 * GiB);
        });

        it("keeps the store open on upload alone while it is under the upload limit", () => {
            // Ratio 4 but only 100 GiB uploaded: open until upload passes 250 GiB.
            // 150 GiB of room means purchases at 100..250 GiB, 151 of them.
            const upload = 100 * GiB;
            assert.equal(
                calculateRedeemableBonus(200 * 50, rfTarget, RF_RATIO, { upload, download: 25 * GiB }),
                151 * GiB
            );
        });

        it("is unknown when the store has a ratio limit but upload or download isn't known", () => {
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO, { upload: null, download: null }), null);
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO, { upload: TiB }), null);
            assert.equal(calculateRedeemableBonus(184000, rfTarget, RF_RATIO), null);
        });

        it("is unknown when the store has a buffer limit but the buffer isn't known", () => {
            assert.equal(calculateRedeemableBonus(45000, lstTarget, LST_RATIO, {}), null);
        });

        it("doesn't need stats when the store has no limits", () => {
            assert.equal(calculateRedeemableBonus(1000, mamTarget, MAM_RATIO, { upload: null, download: null }), 2 * GiB);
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
