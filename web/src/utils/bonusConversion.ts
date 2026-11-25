import type { BonusConversionTarget, BonusLimits, BonusTier } from "../types/tracker";
import { bufferOf, uploadAsBuffer } from "./buffer.ts";
import { bytesToString } from "./format.ts";

export interface ExchangeLimitsResult {
    isBlocked: boolean;
    isBufferCapped: boolean;
    bufferHeadroom: number | null;
    bufferOverAmount: number | null;
    isRatioBlocked: boolean;
    isRatioAbove: boolean;
    isUploadAbove: boolean;
    currentRatio: number | null;
    reason: string | null;
}

export interface NextTierProgress {
    nextTier: BonusTier;
    currentTier: BonusTier | null;
    neededPoints: number;
    progressPct: number;
}

/**
 * Returns the highest value-per-point conversion rate among available tiers.
 * For upload: bytes per point. For tokens: tokens per point.
 */
export function getBestConversionRate(target?: BonusConversionTarget): number {
    if (!target || !target.tiers || target.tiers.length === 0) {
        return 0;
    }
    let best = 0;
    for (const tier of target.tiers) {
        if (tier.points > 0 && tier.value > 0) {
            const rate = tier.value / tier.points;
            if (rate > best) {
                best = rate;
            }
        }
    }
    return best;
}

/**
 * The upload, in bytes, that the points convert to at the best tier, ignoring
 * limits. Use uploadAsBuffer to count it as buffer.
 */
export function calculateReserveBuffer(
    bonusPoints: number | null | undefined,
    target?: BonusConversionTarget
): number {
    if (bonusPoints == null || bonusPoints <= 0 || !target) {
        return 0;
    }
    const bestRate = getBestConversionRate(target);
    return Math.round(bonusPoints * bestRate);
}

/**
 * Evaluates exchange eligibility and limit headroom (e.g. LST 10 TiB buffer cap, Retroflix ratio+upload gate).
 * The buffer limit is on the site's buffer, so without a buffer in `stats` it's
 * worked out from upload and download at `bufferRatio`. Headroom is in buffer bytes.
 */
export function checkExchangeLimits(
    stats: {
        upload?: number | null;
        download?: number | null;
        buffer?: number | null;
    },
    limits: BonusLimits | undefined,
    bufferRatio: number
): ExchangeLimitsResult {
    const result: ExchangeLimitsResult = {
        isBlocked: false,
        isBufferCapped: false,
        bufferHeadroom: null,
        bufferOverAmount: null,
        isRatioBlocked: false,
        isRatioAbove: false,
        isUploadAbove: false,
        currentRatio: null,
        reason: null,
    };

    if (!limits) {
        return result;
    }

    const currentUpload = stats.upload ?? null;
    const currentDownload = stats.download ?? null;
    const currentBuffer = stats.buffer ?? bufferOf(currentUpload, currentDownload, bufferRatio);

    // 1. Buffer Cap Evaluation (e.g. LST 10 TiB)
    if (limits.max_buffer != null && currentBuffer != null) {
        result.bufferHeadroom = Math.max(0, limits.max_buffer - currentBuffer);
        result.bufferOverAmount = Math.max(0, currentBuffer - limits.max_buffer);
        if (currentBuffer >= limits.max_buffer) {
            result.isBufferCapped = true;
            result.isBlocked = true;
            result.reason = "Buffer limit reached (exchange locked)";
        }
    }

    // 2. Compound Ratio + Upload Limit (e.g. Retroflix: ratio > 3.0 AND upload > 250 GiB)
    if (limits.ratio_above != null && limits.upload_above != null && currentUpload != null) {
        let ratio: number | null = null;
        if (currentDownload != null) {
            ratio = currentDownload === 0 ? (currentUpload > 0 ? Infinity : 0) : currentUpload / currentDownload;
        }
        result.currentRatio = ratio;

        result.isRatioAbove = ratio != null && ratio > limits.ratio_above;
        result.isUploadAbove = currentUpload > limits.upload_above;

        if (result.isRatioAbove && result.isUploadAbove) {
            result.isRatioBlocked = true;
            result.isBlocked = true;
            result.reason = `Ineligible: Ratio > ${limits.ratio_above} and Upload > ${bytesToString(limits.upload_above)}`;
        }
    }

    return result;
}

/**
 * Calculates Effective Buffer: Real Buffer + Converted Bonus Points, constrained by active tracker limits.
 * The points convert to upload, which is worth upload / bufferRatio of buffer.
 */
export function calculateEffectiveBuffer(
    realBuffer: number | null | undefined,
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number,
    stats?: {
        upload?: number | null;
        download?: number | null;
    }
): number | null {
    if (realBuffer == null) {
        return null;
    }
    if (bonusPoints == null || bonusPoints <= 0 || !target || !target.tiers || target.tiers.length === 0) {
        return realBuffer;
    }

    const limits = checkExchangeLimits(
        {
            upload: stats?.upload,
            download: stats?.download,
            buffer: realBuffer,
        },
        target.limits,
        bufferRatio
    );

    // If compound rule (ratio + upload) is completely blocking exchange, effective buffer is just real buffer
    if (limits.isRatioBlocked) {
        return realBuffer;
    }

    const theoreticalReserve = uploadAsBuffer(calculateReserveBuffer(bonusPoints, target), bufferRatio);

    // If tracker has a max_buffer cap (e.g. LST 10 TiB):
    if (target.limits?.max_buffer != null) {
        if (realBuffer >= target.limits.max_buffer) {
            return realBuffer;
        }
        return Math.min(target.limits.max_buffer, realBuffer + theoreticalReserve);
    }

    return realBuffer + theoreticalReserve;
}

/**
 * Calculates how much upload can actually be purchased right now using current point balance and tiers.
 * The result is upload, as the store sells it, not buffer.
 */
export function calculateRedeemableBonus(
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number,
    stats?: {
        upload?: number | null;
        download?: number | null;
        buffer?: number | null;
    }
): number {
    if (bonusPoints == null || bonusPoints <= 0 || !target || !target.tiers || target.tiers.length === 0) {
        return 0;
    }

    const limits = checkExchangeLimits(stats || {}, target.limits, bufferRatio);
    if (limits.isBlocked) {
        return 0;
    }

    // Greedily cash out the highest affordable tiers
    const sortedTiers = [...target.tiers].sort((a, b) => b.points - a.points);
    let pointsLeft = bonusPoints;
    let redeemableBytes = 0;

    for (const tier of sortedTiers) {
        if (tier.points <= 0 || tier.value <= 0) continue;
        const count = Math.floor(pointsLeft / tier.points);
        if (count > 0) {
            redeemableBytes += count * tier.value;
            pointsLeft -= count * tier.points;
        }
    }

    // Cap to remaining buffer headroom if a max_buffer limit is present. The
    // headroom is buffer, and each byte of upload is worth 1 / bufferRatio of it.
    if (limits.bufferHeadroom != null) {
        redeemableBytes = Math.min(redeemableBytes, Math.round(limits.bufferHeadroom * bufferRatio));
    }

    return redeemableBytes;
}

/**
 * Calculates token conversions for trackers like OPS.
 */
export function calculateTokensConversion(
    bonusPoints: number | null | undefined,
    target?: BonusConversionTarget
): { totalTokens: number; currentTokens: number } {
    if (bonusPoints == null || bonusPoints <= 0 || !target || !target.tiers || target.tiers.length === 0) {
        return { totalTokens: 0, currentTokens: 0 };
    }

    const bestRate = getBestConversionRate(target);
    const totalTokens = Math.floor(bonusPoints * bestRate);

    // Greedily redeemable tokens right now
    const sortedTiers = [...target.tiers].sort((a, b) => b.points - a.points);
    let pointsLeft = bonusPoints;
    let currentTokens = 0;

    for (const tier of sortedTiers) {
        if (tier.points <= 0 || tier.value <= 0) continue;
        const count = Math.floor(pointsLeft / tier.points);
        if (count > 0) {
            currentTokens += count * tier.value;
            pointsLeft -= count * tier.points;
        }
    }

    return { totalTokens, currentTokens };
}

/**
 * Calculates distance to the next volume discount tier.
 */
export function getNextTierProgress(
    bonusPoints: number | null | undefined,
    target?: BonusConversionTarget
): NextTierProgress | null {
    if (!target || !target.tiers || target.tiers.length === 0) {
        return null;
    }

    const sortedTiers = [...target.tiers].sort((a, b) => a.points - b.points);
    const currentPoints = bonusPoints && bonusPoints > 0 ? bonusPoints : 0;

    let currentTier: BonusTier | null = null;
    let nextTier: BonusTier | null = null;

    for (const tier of sortedTiers) {
        if (currentPoints >= tier.points) {
            currentTier = tier;
        } else {
            nextTier = tier;
            break;
        }
    }

    if (!nextTier) {
        return null; // Already at or above highest tier
    }

    const prevPoints = currentTier ? currentTier.points : 0;
    const tierSpan = nextTier.points - prevPoints;
    const pointsIntoTier = Math.max(0, currentPoints - prevPoints);
    const progressPct = tierSpan > 0 ? Math.min(100, Math.round((pointsIntoTier / tierSpan) * 100)) : 0;

    return {
        nextTier,
        currentTier,
        neededPoints: Math.max(0, nextTier.points - currentPoints),
        progressPct,
    };
}
