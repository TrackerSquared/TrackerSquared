import type { TargetProgression, Tracker, TrackerStats } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { formatRequirementsList, getUnlockInfo, type FormattedRequirement } from "./benefitRegistry";
import { bytesToString } from "./format";

export type ForecastType = "waiting" | "estimating" | null;

export interface ComputedTargetProgress {
  criteriaItems: FormattedRequirement[];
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
  unitSystem: UnitSystemOption = "binary"
): ComputedTargetProgress {
  const groupProg = target.group_progression?.[0];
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
    customMetrics: undefined,
  };

  let criteriaItems: FormattedRequirement[] = [];

  if (target.target_type === "user_group" && groupProg) {
    criteriaItems = formatRequirementsList(
      groupProg.requirements || {},
      groupProg.progression,
      currentStats,
      unitSystem
    );
  } else if (target.target_type === "milestone" && milestoneProg) {
    criteriaItems = formatRequirementsList(
      milestoneProg.requirements || {},
      milestoneProg.progression,
      currentStats,
      unitSystem
    );
  } else if (target.target_type === "unlock" && target.group_progression && target.group_progression.length > 0) {
    criteriaItems = formatRequirementsList(
      target.group_progression[0].requirements || {},
      target.group_progression[0].progression,
      currentStats,
      unitSystem
    );
  }

  const metCount = criteriaItems.filter((i) => i.isMet).length;
  const totalCount = criteriaItems.length;
  const isAllMet = target.is_completed || (totalCount > 0 && metCount === totalCount);

  let progressPct = 0;
  if (target.is_completed || isAllMet) {
    progressPct = 100;
  } else if (totalCount > 0) {
    const avgPct = criteriaItems.reduce((acc, curr) => acc + curr.progressPct, 0) / totalCount;
    progressPct = Math.min(99, Math.round(avgPct));
  }

  // Already completed or met
  if (target.is_completed || isAllMet) {
    return {
      criteriaItems,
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
  const onlyWaitingOnAge = unmetItems.length > 0 && unmetItems.every((i) => i.key === "account_age");

  let forecastType: ForecastType = null;
  let finalEtaDays: number | null = null;

  if (onlyWaitingOnAge && ageDaysNeeded != null && ageDaysNeeded > 0) {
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
    criteriaItems,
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
  };
}
