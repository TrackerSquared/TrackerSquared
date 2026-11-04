import type { BonusConversionTarget } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { bytesToString } from "./format";

export interface CalculatedTier {
  tierIndex: number;
  points: number;
  value: number;
  rewardStr: string;
  rate: number;
  rateStr: string;
  rateUnit: string;
  efficiencyPct: number;
  isBestRate: boolean;
  timesHit: number;
  totalValuePurchased: number;
  totalValuePurchasedStr: string;
  isUnlocked: boolean;
  isNextTarget: boolean;
  neededPoints: number;
  progressPct: number;
  pointsToNextHit: number;
  nextHitProgressPct: number;
  etaDays: number | null;
  etaStr: string | null;
}

export interface TierBreakdownSummary {
  tiers: CalculatedTier[];
  totalTiers: number;
  unlockedTiers: number;
  allUnlocked: boolean;
  bestTier: CalculatedTier | null;
  nextTargetTier: CalculatedTier | null;
  bestRateStr: string;
  bestRateUnit: string;
}

function formatEta(days: number | null): string | null {
  if (days == null || !Number.isFinite(days) || days <= 0) return null;
  if (days < 1 / 24) return "< 1h";
  if (days < 1) return `~${Math.round(days * 24)}h`;
  if (days < 30) return `~${days.toFixed(1)}d`;
  if (days < 365) return `~${Math.round(days / 30)}mo`;
  return "> 1y";
}

export function calculateTierBreakdowns(
  currentBonus: number | null | undefined,
  target: BonusConversionTarget | undefined,
  targetType: "upload" | "tokens",
  dailyBonus?: number | null,
  unitSystem?: UnitSystemOption
): TierBreakdownSummary | null {
  if (!target || !target.tiers || target.tiers.length === 0) {
    return null;
  }

  // Sort tiers ascending by points required
  const rawTiers = [...target.tiers]
    .filter((t) => t.points > 0 && t.value > 0)
    .sort((a, b) => a.points - b.points);

  if (rawTiers.length === 0) {
    return null;
  }

  const userBonus = currentBonus != null && currentBonus > 0 ? currentBonus : 0;

  // Compute rates for efficiency calculation
  const baseRate = rawTiers[0].value / rawTiers[0].points;
  let maxRate = 0;
  for (const t of rawTiers) {
    const rate = t.value / t.points;
    if (rate > maxRate) {
      maxRate = rate;
    }
  }

  let foundNextTarget = false;

  const tiers: CalculatedTier[] = rawTiers.map((t, idx) => {
    const rate = t.value / t.points;
    const isBestRate = Math.abs(rate - maxRate) < 1e-9;
    const timesHit = Math.floor(userBonus / t.points);
    const isUnlocked = timesHit >= 1;

    let isNextTarget = false;
    if (!isUnlocked && !foundNextTarget) {
      isNextTarget = true;
      foundNextTarget = true;
    }

    // Format reward and rate
    let rewardStr: string;
    let rateStr: string;
    let rateUnit: string;
    let totalValuePurchasedStr: string;

    if (targetType === "upload") {
      rewardStr = bytesToString(t.value, unitSystem);
      totalValuePurchasedStr = bytesToString(timesHit * t.value, unitSystem);

      if (rate * 1000 >= 1024 * 1024) {
        rateStr = bytesToString(Math.round(rate * 1000), unitSystem);
        rateUnit = "/ 1k BP";
      } else {
        rateStr = bytesToString(Math.round(rate), unitSystem);
        rateUnit = "/ BP";
      }
    } else {
      rewardStr = `${t.value.toLocaleString()} ${t.value === 1 ? "token" : "tokens"}`;
      totalValuePurchasedStr = `${(timesHit * t.value).toLocaleString()} tokens`;

      const tokensPerPoint = t.value / t.points;
      const pointsPerToken = t.points / t.value;
      if (tokensPerPoint * 1000 >= 1) {
        const tokensPerK = (tokensPerPoint * 1000).toLocaleString(undefined, { maximumFractionDigits: 1 });
        rateStr = `${tokensPerK} Tokens`;
        rateUnit = "/ 1k BP";
      } else {
        rateStr = "1 Token";
        rateUnit = `per ${Math.round(pointsPerToken).toLocaleString()} BP`;
      }
    }

    const efficiencyPct = baseRate > 0 ? Math.round(((rate - baseRate) / baseRate) * 100) : 0;
    const neededPoints = Math.max(0, t.points - userBonus);
    const progressPct = t.points > 0 ? Math.min(100, Math.max(0, Math.round((userBonus / t.points) * 100))) : 0;

    const pointsToNextHit = (timesHit + 1) * t.points - userBonus;
    const nextHitProgressPct =
      t.points > 0 ? Math.min(100, Math.max(0, Math.round(((userBonus % t.points) / t.points) * 100))) : 0;

    const effectiveNeededForEta = isUnlocked ? pointsToNextHit : neededPoints;
    const etaDays = dailyBonus && dailyBonus > 0 ? effectiveNeededForEta / dailyBonus : null;
    const etaStr = formatEta(etaDays);

    return {
      tierIndex: idx + 1,
      points: t.points,
      value: t.value,
      rewardStr,
      rate,
      rateStr,
      rateUnit,
      efficiencyPct,
      isBestRate,
      timesHit,
      totalValuePurchased: timesHit * t.value,
      totalValuePurchasedStr,
      isUnlocked,
      isNextTarget,
      neededPoints,
      progressPct,
      pointsToNextHit,
      nextHitProgressPct,
      etaDays,
      etaStr,
    };
  });

  const totalTiers = tiers.length;
  const unlockedTiers = tiers.filter((t) => t.isUnlocked).length;
  const allUnlocked = unlockedTiers === totalTiers;
  const bestTier = tiers.find((t) => t.isBestRate) || tiers[tiers.length - 1];
  const nextTargetTier = tiers.find((t) => t.isNextTarget) || null;

  return {
    tiers,
    totalTiers,
    unlockedTiers,
    allUnlocked,
    bestTier,
    nextTargetTier,
    bestRateStr: bestTier?.rateStr || "—",
    bestRateUnit: bestTier?.rateUnit || "",
  };
}
