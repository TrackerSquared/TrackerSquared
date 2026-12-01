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
 * Effective Buffer: the buffer you'd have if every bonus point were spent at
 * the best rate. It's potential, so the store's limits don't apply: what can
 * be bought right now is calculateRedeemableBonus.
 */
export function calculateEffectiveBuffer(
    realBuffer: number | null | undefined,
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number
): number | null {
    if (realBuffer == null) {
        return null;
    }
    return realBuffer + uploadAsBuffer(calculateReserveBuffer(bonusPoints, target), bufferRatio);
}

export interface PurchaseStep {
    tier: BonusTier;
    count: number;
}

// A way to spend bonus points in the store, in buying order.
export interface PurchasePlan {
    steps: PurchaseStep[];
    upload: number;
    pointsSpent: number;
    pointsLeft: number;
}

/**
 * How much upload can be bought and the store still allow another purchase:
 * Infinity with no limits, negative when it's already locked, and null when
 * there are limits but the stats they depend on aren't known. Both limits are
 * checked before each purchase, so the last one may go past them.
 *
 * Download doesn't change while buying, so each limit is a ceiling on upload.
 * - Ratio + upload gate (Retroflix): open while ratio <= ratio_above or
 *   upload <= upload_above.
 * - Buffer limit (LST): open while buffer < max_buffer. Each byte of upload
 *   is worth 1 / bufferRatio of buffer.
 */
export function exchangeRoom(
    limits: BonusLimits | undefined,
    bufferRatio: number,
    stats?: {
        upload?: number | null;
        download?: number | null;
        buffer?: number | null;
    }
): number | null {
    const upload = stats?.upload ?? null;
    const download = stats?.download ?? null;
    let room = Infinity;

    if (limits?.ratio_above != null && limits.upload_above != null) {
        if (upload == null || download == null) return null;
        room = Math.min(room, Math.floor(Math.max(limits.ratio_above * download, limits.upload_above) - upload));
    }
    if (limits?.max_buffer != null) {
        const buffer = stats?.buffer ?? bufferOf(upload, download, bufferRatio);
        if (buffer == null) return null;
        // The most upload that leaves buffer under the limit.
        room = Math.min(room, Math.ceil((limits.max_buffer - buffer) * bufferRatio) - 1);
    }
    return room;
}

/**
 * The purchases that buy the most upload right now, or null when the store
 * has limits but the stats they depend on aren't known (e.g. a point that only
 * recorded bonus points). Ties go to the plan that spends fewer points.
 *
 * Any purchases that keep upload within exchangeRoom are allowed, then one
 * more of any tier. So each tier (or none) is tried as that last purchase, and
 * the rest of the points fill the room as fully as they can.
 */
export function bestPurchase(
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number,
    stats?: {
        upload?: number | null;
        download?: number | null;
        buffer?: number | null;
    }
): PurchasePlan | null {
    const points = bonusPoints != null && bonusPoints > 0 ? bonusPoints : 0;
    const room = exchangeRoom(target?.limits, bufferRatio, stats);
    if (room == null) return null;

    let best: PurchasePlan = { steps: [], upload: 0, pointsSpent: 0, pointsLeft: points };
    const tiers = (target?.tiers ?? []).filter((t) => t.points > 0 && t.value > 0).sort((a, b) => b.value - a.value);
    if (room < 0 || tiers.length === 0) return best;

    for (const last of [null, ...tiers]) {
        const budget = points - (last?.points ?? 0);
        if (budget < 0) continue;
        const counts = fillRoom(tiers, room, budget);
        if (last) counts[tiers.indexOf(last)] += 1;

        let upload = 0;
        let spent = 0;
        tiers.forEach((t, i) => {
            upload += counts[i] * t.value;
            spent += counts[i] * t.points;
        });
        if (upload > best.upload || (upload === best.upload && spent < best.pointsSpent)) {
            // The last purchase's tier goes at the end, so it's bought last.
            const steps = tiers.map((tier, i) => ({ tier, count: counts[i] })).filter((s) => s.count > 0 && s.tier !== last);
            if (last) steps.push({ tier: last, count: counts[tiers.indexOf(last)] });
            best = { steps, upload, pointsSpent: spent, pointsLeft: points - spent };
        }
    }
    return best;
}

// How many of each tier (sorted by value, largest first) buy the most upload
// within `room` and `budget` points. It tries every count of each tier but the
// smallest, which then takes as many as fit, and skips any branch that can't
// beat the best so far. Counts are capped by points, so it stays small.
function fillRoom(tiers: BonusTier[], room: number, budget: number): number[] {
    // The best upload per point from each tier onwards, to bound a branch.
    const rateFrom = tiers.map((_, i) => Math.max(...tiers.slice(i).map((t) => t.value / t.points)));
    const counts = tiers.map(() => 0);
    let best = { counts: [...counts], upload: 0, points: 0 };

    const search = (i: number, roomLeft: number, budgetLeft: number, upload: number, spent: number) => {
        const tier = tiers[i];
        const most = Math.min(Math.floor(roomLeft / tier.value), Math.floor(budgetLeft / tier.points));
        if (i === tiers.length - 1) {
            const total = upload + most * tier.value;
            const totalSpent = spent + most * tier.points;
            if (total > best.upload || (total === best.upload && totalSpent < best.points)) {
                counts[i] = most;
                best = { counts: [...counts], upload: total, points: totalSpent };
                counts[i] = 0;
            }
            return;
        }
        for (let n = most; n >= 0; n--) {
            const nextRoom = roomLeft - n * tier.value;
            const nextBudget = budgetLeft - n * tier.points;
            const nextUpload = upload + n * tier.value;
            if (nextUpload + Math.min(nextRoom, nextBudget * rateFrom[i + 1]) < best.upload) continue;
            counts[i] = n;
            search(i + 1, nextRoom, nextBudget, nextUpload, spent + n * tier.points);
        }
        counts[i] = 0;
    };
    search(0, room, budget, 0, 0);
    return best.counts;
}

/**
 * The most upload the points can buy right now (bestPurchase). The result is
 * upload, as the store sells it, not buffer. Null when the store has limits
 * but the stats they depend on aren't known.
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
): number | null {
    if (bonusPoints == null || bonusPoints <= 0 || !target || !target.tiers || target.tiers.length === 0) {
        return 0;
    }
    return bestPurchase(bonusPoints, target, bufferRatio, stats)?.upload ?? null;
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
