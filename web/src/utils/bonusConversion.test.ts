import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    getBestConversionRate,
    calculateReserveBuffer,
    checkExchangeLimits,
    calculateEffectiveBuffer,
    calculateRedeemableBonus,
    calculateTokensConversion,
    getNextTierProgress,
} from "./bonusConversion.ts";
import type { BonusConversionTarget } from "../types/tracker.ts";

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
            const check = checkExchangeLimits({ buffer: currentBuffer }, lstTarget.limits);

            assert.equal(check.isBufferCapped, false);
            assert.equal(check.isBlocked, false);
            assert.equal(check.bufferHeadroom, max - currentBuffer);

            // With 40,000 points (100 GiB reserve), effective buffer should add full 100 GiB
            const effective = calculateEffectiveBuffer(currentBuffer, 40000, lstTarget);
            assert.equal(effective, currentBuffer + 107374182400);

            // When buffer is at 11 TiB (over limit)
            const overBuffer = 12094627905536; // 11 TiB
            const overCheck = checkExchangeLimits({ buffer: overBuffer }, lstTarget.limits);
            assert.equal(overCheck.isBufferCapped, true);
            assert.equal(overCheck.isBlocked, true);
            assert.equal(overCheck.bufferHeadroom, 0);
            assert.equal(overCheck.bufferOverAmount, overBuffer - max);

            // Effective buffer is capped at current buffer (no more can be added)
            const effectiveOver = calculateEffectiveBuffer(overBuffer, 40000, lstTarget);
            assert.equal(effectiveOver, overBuffer);
        });

        it("evaluates Retroflix ratio + upload compound limit", () => {
            // Case 1: ratio 4.0 but upload only 100 GiB -> Eligible
            const check1 = checkExchangeLimits(
                { upload: 107374182400, download: 26843545600 },
                rfTarget.limits
            );
            assert.equal(check1.isRatioBlocked, false);
            assert.equal(check1.isBlocked, false);

            // Case 2: upload 300 GiB but ratio 2.0 -> Eligible
            const check2 = checkExchangeLimits(
                { upload: 322122547200, download: 161061273600 },
                rfTarget.limits
            );
            assert.equal(check2.isRatioBlocked, false);
            assert.equal(check2.isBlocked, false);

            // Case 3: upload 300 GiB AND ratio 4.0 -> Blocked!
            const check3 = checkExchangeLimits(
                { upload: 322122547200, download: 80530636800 },
                rfTarget.limits
            );
            assert.equal(check3.isRatioBlocked, true);
            assert.equal(check3.isBlocked, true);

            // Effective buffer does not add reserve when blocked
            const realBuffer = 322122547200 - 80530636800;
            const effective = calculateEffectiveBuffer(realBuffer, 1000, rfTarget, {
                upload: 322122547200,
                download: 80530636800,
            });
            assert.equal(effective, realBuffer);
        });
    });

    describe("calculateRedeemableBonus", () => {
        it("calculates liquid buffer affordable right now", () => {
            // MAM: 1,200 points -> 2x 500 = 1,000 points = 2 GiB
            assert.equal(calculateRedeemableBonus(1200, mamTarget), 2 * 1073741824);

            // LST: 45,000 points -> 1x 40,000 (100 GiB) + 1x 3,500 (2 GiB) = 102 GiB
            assert.equal(
                calculateRedeemableBonus(45000, lstTarget, { buffer: 1000 }),
                107374182400 + 2147483648
            );

            // When buffer is over 10 TiB on LST -> Redeemable is 0
            assert.equal(
                calculateRedeemableBonus(45000, lstTarget, { buffer: 12000000000000 }),
                0
            );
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
