import type { GroupProgression, MilestoneProgression, Requirements, TargetProgression, Tracker, TrackerStats } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { formatRequirementsList, getUnlockInfo, type FormattedRequirement } from "./benefitRegistry.ts";
import { bytesToString } from "./format.ts";
import { customMetricTypes } from "./customMetrics.ts";

export type ForecastType = "waiting" | "estimating" | null;

export interface AnyOfAlternative {
  items: FormattedRequirement[];
  isMet: boolean;
  progressPct: number;
}

// A requirement's any_of: met when one alternative is met, and as far along
// as its furthest alternative.
export interface AnyOfProgress {
  alternatives: AnyOfAlternative[];
  bestIndex: number;
  isMet: boolean;
  progressPct: number;
}

export interface ComputedTargetProgress {
  // The group the target is measured against (for an unlock, the closest of
  // the groups that grant it), or its milestone.
  group?: GroupProgression;
  milestone?: MilestoneProgression;
  criteriaItems: FormattedRequirement[];
  anyOf: AnyOfProgress | null;
  // Counts include the any_of as one criterion.
  metCount: number;
  totalCount: number;
  isAllMet: boolean;
  progressPct: number;
  forecastType: ForecastType;
  etaDays: number | null;
  etaText: string | null;
  dailyVelocityText: string | null;
  targetUnlockDate: Date | null;
  sampleDays: number | null;
  // Unmet custom metric requirements. Custom metrics keep no history, so
  // while any of these is unmet there is no forecast.
  noForecastItems: FormattedRequirement[];
}

// Overall progress of one set of requirements: the average of each
// requirement's progress, held under 100 until every one is met.
function overallPct(items: { isMet: boolean; progressPct: number }[], isMet = false): number {
  if (isMet || (items.length > 0 && items.every((i) => i.isMet))) return 100;
  if (items.length === 0) return 0;
  const avg = items.reduce((acc, curr) => acc + curr.progressPct, 0) / items.length;
  return Math.min(99, Math.round(avg));
}

type CurrentStats = Parameters<typeof formatRequirementsList>[2];

export function evaluateAnyOf(
  requirements: Requirements,
  remaining: Requirements | undefined,
  currentStats: CurrentStats,
  unitSystem: UnitSystemOption
): AnyOfProgress | null {
  if (!requirements.any_of || requirements.any_of.length === 0) return null;
  const alternatives = requirements.any_of.map((alt, i) => {
    const altItems = formatRequirementsList(alt, remaining?.any_of?.[i], currentStats, unitSystem);
    const pct = overallPct(altItems);
    return { items: altItems, isMet: pct === 100, progressPct: pct };
  });
  let bestIndex = 0;
  alternatives.forEach((alt, i) => {
    if (alt.progressPct > alternatives[bestIndex].progressPct) bestIndex = i;
  });
  const best = alternatives[bestIndex];
  return { alternatives, bestIndex, isMet: best.isMet, progressPct: best.progressPct };
}

function evaluateRequirements(
  requirements: Requirements,
  remaining: Requirements | undefined,
  currentStats: CurrentStats,
  unitSystem: UnitSystemOption
): { items: FormattedRequirement[]; anyOf: AnyOfProgress | null; criteria: { isMet: boolean; progressPct: number }[] } {
  const items = formatRequirementsList(requirements, remaining, currentStats, unitSystem);
  const anyOf = evaluateAnyOf(requirements, remaining, currentStats, unitSystem);
  return { items, anyOf, criteria: anyOf ? [...items, anyOf] : items };
}

export function formatTargetTitle(target: TargetProgression, tracker?: Tracker): string {
  if (target.target_type === "unlock") {
    if (target.target_ref === "inviteForums") {
      return tracker?.name ? `${tracker.name} Invite Forums` : "Invite Forums";
    }
    const info = getUnlockInfo({ type: target.target_ref });
    return tracker?.name ? `${tracker.name} ${info.title}` : info.title;
  }
  return target.target_ref;
}

export function computeTargetProgress(
  target: TargetProgression,
  tracker?: Tracker,
  trackerStats?: TrackerStats | null,
  unitSystem: UnitSystemOption = "binary",
  customMetrics?: Record<string, unknown>
): ComputedTargetProgress {
  const milestoneProg = target.milestone_progression?.[0];

  const joinDate = tracker?.join_date ? new Date(tracker.join_date) : null;
  const accountAgeSeconds = joinDate && !isNaN(joinDate.getTime())
    ? Math.max(0, (Date.now() - joinDate.getTime()) / 1000)
    : null;

  const up = trackerStats?.current.upload ?? 0;
  const down = trackerStats?.current.download ?? 0;
  const ratio = down > 0 ? up / down : null;

  const currentStats = {
    upload: trackerStats?.current.upload ?? null,
    download: trackerStats?.current.download ?? null,
    ratio,
    seedsize: trackerStats?.current.seedsize ?? null,
    accountAgeSeconds,
    avgSeedtimeSeconds: trackerStats?.current.average_seedtime ?? null,
    uploads: trackerStats?.current.uploads ?? null,
    bonusPoints: trackerStats?.current.bonus_points ?? null,
    customMetrics,
    customMetricTypes: customMetricTypes(tracker?.definition),
  };

  // The group (or milestone) whose requirements this target is measured
  // against. An unlock can come from several groups, one per track; the one
  // closest to done is shown, so the choice doesn't depend on the order the
  // server lists them in.
  let groupProg: GroupProgression | undefined;
  let evaluated: ReturnType<typeof evaluateRequirements> = { items: [], anyOf: null, criteria: [] };

  if (target.target_type === "user_group" || target.target_type === "unlock") {
    let bestPct = -1;
    for (const group of target.group_progression ?? []) {
      const candidate = evaluateRequirements(group.requirements || {}, group.remaining, currentStats, unitSystem);
      const pct = overallPct(candidate.criteria, group.is_met);
      if (pct > bestPct) {
        bestPct = pct;
        groupProg = group;
        evaluated = candidate;
      }
    }
  } else if (target.target_type === "milestone" && milestoneProg) {
    evaluated = evaluateRequirements(milestoneProg.requirements || {}, milestoneProg.remaining, currentStats, unitSystem);
  }

  const { items: criteriaItems, anyOf, criteria } = evaluated;
  const metCount = criteria.filter((i) => i.isMet).length;
  const totalCount = criteria.length;
  const isAllMet = target.is_completed || (totalCount > 0 && metCount === totalCount);

  const progressPct = target.is_completed ? 100 : overallPct(criteria);

  // Already completed or met
  if (target.is_completed || isAllMet) {
    return {
      group: groupProg,
      milestone: milestoneProg,
      criteriaItems,
      anyOf,
      metCount,
      totalCount,
      isAllMet: true,
      progressPct: 100,
      forecastType: null,
      etaDays: 0,
      etaText: null,
      dailyVelocityText: null,
      targetUnlockDate: null,
      sampleDays: null,
      noForecastItems: [],
    };
  }

  const unmetItems = criteriaItems.filter((i) => !i.isMet);

  // 1. Account age check
  const ageItem = criteriaItems.find((i) => i.key === "account_age" && !i.isMet);
  let ageDaysNeeded: number | null = null;
  let targetUnlockDate: Date | null = null;
  if (ageItem) {
    const ageReq = groupProg?.requirements?.account_age || milestoneProg?.requirements?.account_age;
    const currentAge = currentStats.accountAgeSeconds ?? 0;
    if (ageReq != null && ageReq > currentAge) {
      ageDaysNeeded = (ageReq - currentAge) / 86400;
      if (joinDate) {
        targetUnlockDate = new Date(joinDate.getTime() + ageReq * 1000);
      }
    }
  }

  // 2. Upload velocity check (checking actual 30d range returned)
  let uploadDaysNeeded: number | null = null;
  let velocityStr: string | null = null;
  let actualSampleDays: number | null = null;

  const uploadItem = criteriaItems.find((i) => i.key === "upload" && !i.isMet);
  if (uploadItem && trackerStats?.delta.upload && trackerStats.delta.upload > 0) {
    const uploadReq = groupProg?.requirements?.upload || milestoneProg?.requirements?.upload;
    const currentUp = currentStats.upload ?? 0;
    if (uploadReq != null && uploadReq > currentUp) {
      const uploadDiff = uploadReq - currentUp;

      // Determine actual range duration returned from backend
      let sampleDays = 30; // fallback to 30d as requested
      if (trackerStats.start && trackerStats.end) {
        const startMs = new Date(trackerStats.start).getTime();
        const endMs = new Date(trackerStats.end).getTime();
        if (!isNaN(startMs) && !isNaN(endMs) && endMs > startMs) {
          sampleDays = Math.max(0.5, (endMs - startMs) / (1000 * 60 * 60 * 24));
        }
      }
      actualSampleDays = sampleDays;
      const dailyUploadSpeed = trackerStats.delta.upload / sampleDays;
      if (dailyUploadSpeed > 0) {
        uploadDaysNeeded = uploadDiff / dailyUploadSpeed;
        velocityStr = `+${bytesToString(dailyUploadSpeed, unitSystem)} / day`;
      }
    }
  }

  // Differentiate between "waiting" and "estimating"
  // Waiting = the only unmet metric(s) is account age (or purely time-based).
  // Estimating = progress depends on variable activity (upload speed estimate based on 30d).
  const isUnmetCustom = (i: FormattedRequirement) => !i.isMet && i.key.startsWith("custom_");
  const noForecastItems = unmetItems.filter(isUnmetCustom);
  // An unmet any_of only blocks a forecast when every way through it needs a
  // custom metric.
  if (anyOf && !anyOf.isMet && anyOf.alternatives.every((alt) => alt.items.some(isUnmetCustom))) {
    noForecastItems.push(...anyOf.alternatives[anyOf.bestIndex].items.filter(isUnmetCustom));
  }
  const onlyWaitingOnAge =
    (!anyOf || anyOf.isMet) && unmetItems.length > 0 && unmetItems.every((i) => i.key === "account_age");

  let forecastType: ForecastType = null;
  let finalEtaDays: number | null = null;

  if (noForecastItems.length > 0) {
    // An estimate from upload or account age alone would undersell the wait.
    velocityStr = null;
  } else if (onlyWaitingOnAge && ageDaysNeeded != null && ageDaysNeeded > 0) {
    forecastType = "waiting";
    finalEtaDays = ageDaysNeeded;
  } else if (uploadDaysNeeded != null && uploadDaysNeeded > 0) {
    forecastType = "estimating";
    if (ageDaysNeeded != null && ageDaysNeeded > 0) {
      finalEtaDays = Math.max(uploadDaysNeeded, ageDaysNeeded);
    } else {
      finalEtaDays = uploadDaysNeeded;
    }
  } else if (ageDaysNeeded != null && ageDaysNeeded > 0) {
    // Multiple metrics unmet, but age has an ETA while upload has no recent velocity
    forecastType = "estimating";
    finalEtaDays = ageDaysNeeded;
  }

  let etaText: string | null = null;
  if (finalEtaDays != null && finalEtaDays > 0) {
    if (finalEtaDays < 1) etaText = "< 1 day";
    else if (finalEtaDays < 14) etaText = `~${Math.ceil(finalEtaDays)}d`;
    else if (finalEtaDays < 60) etaText = `~${Math.round(finalEtaDays / 7)}w`;
    else if (finalEtaDays < 365) etaText = `~${(finalEtaDays / 30).toFixed(1)}mo`;
    else etaText = `~${(finalEtaDays / 365).toFixed(1)}y`;
  }

  return {
    group: groupProg,
    milestone: milestoneProg,
    criteriaItems,
    anyOf,
    metCount,
    totalCount,
    isAllMet: false,
    progressPct,
    forecastType,
    etaDays: finalEtaDays,
    etaText,
    dailyVelocityText: velocityStr,
    targetUnlockDate,
    sampleDays: actualSampleDays,
    noForecastItems,
  };
}
