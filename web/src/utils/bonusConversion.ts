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

export interface StoreStats {
    upload?: number | null;
    download?: number | null;
    buffer?: number | null;
}

// "unlimited": the store has no limits. "unknown": it has limits, but the
// stats they depend on aren't known.
export type StoreState = "unlimited" | "open" | "locked" | "unknown";

// One of the store's limits. `room` is how much upload can be bought and the
// store still allow another purchase: negative when this limit has locked it,
// null when the stats it needs aren't known.
export type StoreGate =
    | {
          // Open while buffer < limit (LST).
          kind: "buffer";
          buffer: number | null;
          limit: number;
          room: number | null;
          blocking: boolean;
      }
    | {
          // Open while ratio <= ratioLimit or upload <= uploadLimit (Retroflix).
          kind: "ratio";
          ratio: number | null;
          upload: number | null;
          ratioLimit: number;
          uploadLimit: number;
          room: number | null;
          blocking: boolean;
      };

export interface StoreStatus {
    state: StoreState;
    // The smallest room of the gates: Infinity with none, null when any is unknown.
    room: number | null;
    gates: StoreGate[];
}

/**
 * Whether the bonus store will sell upload right now, and how much more it
 * will sell. The store checks its limits before each purchase, so the last
 * purchase may go past them: room is what can be bought with another
 * purchase still allowed after it.
 *
 * Download doesn't change while buying, so each limit is a ceiling on upload.
 * The buffer limit is on the site's buffer, worked out from upload and
 * download at `bufferRatio` when `stats` has no buffer. Each byte of upload is
 * worth 1 / bufferRatio of buffer.
 */
export function storeStatus(limits: BonusLimits | undefined, bufferRatio: number, stats: StoreStats = {}): StoreStatus {
    const upload = stats.upload ?? null;
    const download = stats.download ?? null;
    const gates: StoreGate[] = [];

    if (limits?.max_buffer != null) {
        const buffer = stats.buffer ?? bufferOf(upload, download, bufferRatio);
        // The most upload that leaves buffer under the limit.
        const room = buffer == null ? null : Math.ceil((limits.max_buffer - buffer) * bufferRatio) - 1;
        gates.push({ kind: "buffer", buffer, limit: limits.max_buffer, room, blocking: room != null && room < 0 });
    }

    if (limits?.ratio_above != null && limits.upload_above != null) {
        let ratio: number | null = null;
        if (upload != null && download != null) {
            ratio = download === 0 ? (upload > 0 ? Infinity : 0) : upload / download;
        }
        const room =
            upload == null || download == null
                ? null
                : Math.floor(Math.max(limits.ratio_above * download, limits.upload_above) - upload);
        gates.push({
            kind: "ratio",
            ratio,
            upload,
            ratioLimit: limits.ratio_above,
            uploadLimit: limits.upload_above,
            room,
            blocking: room != null && room < 0,
        });
    }

    if (gates.length === 0) return { state: "unlimited", room: Infinity, gates };

    // A limit that's known to lock the store locks it, whatever the others say.
    const locked = gates.some((g) => g.blocking);
    const unknown = gates.some((g) => g.room == null);
    const room = unknown ? null : Math.min(...gates.map((g) => g.room as number));
    return { state: locked ? "locked" : unknown ? "unknown" : "open", room, gates };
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
    // The last purchase goes past the store's limits, which locks it.
    locksAfter: boolean;
}

/**
 * What to buy right now: the tier with the best rate first, as many as the
 * points and the store allow, then the next best. Equal rates go to the
 * larger tier. Null when the store's state is unknown; empty when it's locked.
 */
export function planPurchase(
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number,
    stats?: StoreStats
): PurchasePlan | null {
    const points = bonusPoints != null && bonusPoints > 0 ? bonusPoints : 0;
    const { state, room } = storeStatus(target?.limits, bufferRatio, stats);
    if (state === "unknown" || room == null) return null;

    const plan: PurchasePlan = { steps: [], upload: 0, pointsSpent: 0, pointsLeft: points, locksAfter: false };
    if (state === "locked") return plan;

    const tiers = (target?.tiers ?? [])
        .filter((t) => t.points > 0 && t.value > 0)
        .sort((a, b) => b.value / b.points - a.value / a.points || b.value - a.value);

    for (const tier of tiers) {
        const roomLeft = room - plan.upload;
        if (roomLeft < 0) break;
        const affordable = Math.floor(plan.pointsLeft / tier.points);
        // Every purchase made while still within the room is allowed.
        const count = Math.min(affordable, Math.floor(roomLeft / tier.value) + 1);
        if (count <= 0) continue;
        plan.steps.push({ tier, count });
        plan.upload += count * tier.value;
        plan.pointsSpent += count * tier.points;
        plan.pointsLeft -= count * tier.points;
    }
    plan.locksAfter = plan.upload > room;
    return plan;
}

/**
 * The upload the points can buy right now (planPurchase). The result is
 * upload, as the store sells it, not buffer. Null when the store has limits
 * but the stats they depend on aren't known, unless there's nothing to spend.
 */
export function calculateRedeemableBonus(
    bonusPoints: number | null | undefined,
    target: BonusConversionTarget | undefined,
    bufferRatio: number,
    stats?: StoreStats
): number | null {
    if (bonusPoints == null || bonusPoints <= 0 || !target?.tiers?.length) return 0;
    return planPurchase(bonusPoints, target, bufferRatio, stats)?.upload ?? null;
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
