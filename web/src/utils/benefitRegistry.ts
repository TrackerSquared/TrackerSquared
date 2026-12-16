import type { CustomMetricDef, Unlock, Requirements } from "../types/tracker";
import { bytesToString, formatDetailedDuration, formatShortDuration } from "./format.ts";
import { customMetricLabel, formatCustomMetricValue } from "./customMetrics.ts";
import type { UnitSystemOption } from "../types/settings";

export interface UnlockDisplayInfo {
  type: string;
  title: string;
  description: string;
  badgeLabel: string;
  iconType: "forums" | "freeleech" | "multiplier" | "invite" | "token" | "star";
}

const UNLOCK_DICTIONARY: Record<
  string,
  {
    title: string;
    description: string;
    badgeLabel?: string;
    iconType: UnlockDisplayInfo["iconType"];
  }
> = {
  inviteForums: {
    title: "Invite Forums",
    description: "Access to official tracker recruitment and invite forums.",
    badgeLabel: "Recruitment Access",
    iconType: "forums",
  },
  freeleech: {
    title: "Sitewide Freeleech",
    description: "Downloads do not count against your download buffer.",
    badgeLabel: "Freeleech",
    iconType: "freeleech",
  },
  personalFreeleech: {
    title: "Personal Freeleech",
    description: "Personal freeleech tokens or permanent personal freeleech.",
    badgeLabel: "Personal Freeleech",
    iconType: "freeleech",
  },
  doubleUpload: {
    title: "Double Upload",
    description: "Earn 2x upload credit on all seeded torrents.",
    badgeLabel: "2x Upload",
    iconType: "multiplier",
  },
  invites: {
    title: "Tracker Invites",
    description: "Receive user invite codes to invite friends.",
    badgeLabel: "Invites",
    iconType: "invite",
  },
  tokens: {
    title: "Bonus Tokens",
    description: "Special tokens for slot purchases or freeleech redemption.",
    badgeLabel: "Tokens",
    iconType: "token",
  },
};

export function getUnlockInfo(unlock: Unlock): UnlockDisplayInfo {
  const base = UNLOCK_DICTIONARY[unlock.type] || {
    title: unlock.type.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase()),
    description: "Unlocked tracker capability or privilege.",
    badgeLabel: unlock.type,
    iconType: "star" as const,
  };

  let title = base.title;
  let badgeLabel = base.badgeLabel || base.title;

  if (unlock.count != null && unlock.count > 0) {
    title = `${unlock.count}x ${title}`;
    badgeLabel = `${unlock.count}x ${badgeLabel}`;
  }

  if (unlock.one_time) {
    badgeLabel = `${badgeLabel} (1-time)`;
  }

  return {
    type: unlock.type,
    title,
    description: base.description,
    badgeLabel,
    iconType: base.iconType,
  };
}

export interface FormattedRequirement {
  key: string;
  label: string;
  requiredText: string;
  valueText: string;
  badgeText: string;
  currentText: string;
  remainingText?: string;
  diffText?: string;
  detailedRequiredText?: string;
  detailedCurrentText?: string;
  detailedDiffText?: string;
  detailedRemainingText?: string;
  isMet: boolean;
  progressPct: number;
  // A custom metric's icon from its definition.
  icon?: string;
}

export function formatRequirementsList(
  requirements: Requirements,
  progressionDiff: Requirements | undefined,
  currentStats: {
    upload?: number | null;
    download?: number | null;
    seedsize?: number | null;
    ratio?: number | null;
    accountAgeSeconds?: number | null;
    avgSeedtimeSeconds?: number | null;
    uploads?: number | null;
    bonusPoints?: number | null;
    customMetrics?: Record<string, unknown>;
    // Each custom metric's declaration, for its name and its type (so bytes read as sizes).
    customMetricDefs?: Record<string, CustomMetricDef>;
  },
  unitSystem?: UnitSystemOption
): FormattedRequirement[] {
  const items: FormattedRequirement[] = [];

  // 1. Ratio
  if (requirements.ratio != null) {
    const required = requirements.ratio;
    const current = currentStats.ratio ?? 0;
    const diff = progressionDiff?.ratio;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "ratio",
      label: "Ratio",
      requiredText: `Ratio ${required.toFixed(2)}`,
      valueText: required.toFixed(2),
      badgeText: `Ratio: ${required.toFixed(2)}`,
      currentText: current.toFixed(2),
      remainingText: remaining.toFixed(2),
      diffText: diff != null && diff > 0 ? `+${diff.toFixed(2)} ratio needed` : undefined,
      detailedCurrentText: current.toFixed(2),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 2. Upload
  if (requirements.upload != null) {
    const required = requirements.upload;
    const current = currentStats.upload ?? 0;
    const diff = progressionDiff?.upload;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "upload",
      label: "Uploaded",
      requiredText: bytesToString(required, unitSystem),
      valueText: bytesToString(required, unitSystem),
      badgeText: `Upload: ${bytesToString(required, unitSystem)}`,
      currentText: bytesToString(current, unitSystem),
      remainingText: bytesToString(remaining, unitSystem),
      diffText: diff != null && diff > 0 ? `${bytesToString(diff, unitSystem)} needed` : undefined,
      detailedCurrentText: bytesToString(current, unitSystem),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 3. Download
  if (requirements.download != null) {
    const required = requirements.download;
    const current = currentStats.download ?? 0;
    const diff = progressionDiff?.download;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "download",
      label: "Downloaded",
      requiredText: bytesToString(required, unitSystem),
      valueText: bytesToString(required, unitSystem),
      badgeText: `Download: ${bytesToString(required, unitSystem)}`,
      currentText: bytesToString(current, unitSystem),
      remainingText: bytesToString(remaining, unitSystem),
      diffText: diff != null && diff > 0 ? `${bytesToString(diff, unitSystem)} needed` : undefined,
      detailedCurrentText: bytesToString(current, unitSystem),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 4. Seedsize
  if (requirements.seedsize != null) {
    const required = requirements.seedsize;
    const current = currentStats.seedsize ?? 0;
    const diff = progressionDiff?.seedsize;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "seedsize",
      label: "Seed Size",
      requiredText: bytesToString(required, unitSystem),
      valueText: bytesToString(required, unitSystem),
      badgeText: `Seed Size: ${bytesToString(required, unitSystem)}`,
      currentText: bytesToString(current, unitSystem),
      remainingText: bytesToString(remaining, unitSystem),
      diffText: diff != null && diff > 0 ? `${bytesToString(diff, unitSystem)} needed` : undefined,
      detailedCurrentText: bytesToString(current, unitSystem),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 5. Account Age
  if (requirements.account_age != null) {
    const required = requirements.account_age;
    const current = currentStats.accountAgeSeconds ?? 0;
    const diff = progressionDiff?.account_age;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "account_age",
      label: "Account Age",
      requiredText: formatShortDuration(required),
      valueText: formatShortDuration(required),
      badgeText: `Age: ${formatShortDuration(required)}`,
      currentText: formatShortDuration(current),
      remainingText: formatShortDuration(remaining),
      diffText: diff != null && diff > 0 ? `${formatShortDuration(diff)} left` : undefined,
      detailedRequiredText: formatDetailedDuration(required),
      detailedCurrentText: formatDetailedDuration(current),
      detailedDiffText: diff != null && diff > 0 ? `${formatDetailedDuration(diff)} left` : undefined,
      detailedRemainingText: formatDetailedDuration(remaining),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 6. Avg Seedtime
  if (requirements.average_seedtime != null) {
    const required = requirements.average_seedtime;
    const current = currentStats.avgSeedtimeSeconds ?? 0;
    const diff = progressionDiff?.average_seedtime;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "average_seedtime",
      label: "Avg Seedtime",
      requiredText: formatShortDuration(required),
      valueText: formatShortDuration(required),
      badgeText: `Seedtime: ${formatShortDuration(required)}`,
      currentText: formatShortDuration(current),
      remainingText: formatShortDuration(remaining),
      diffText: diff != null && diff > 0 ? `${formatShortDuration(diff)} needed` : undefined,
      detailedRequiredText: formatDetailedDuration(required),
      detailedCurrentText: formatDetailedDuration(current),
      detailedDiffText: diff != null && diff > 0 ? `${formatDetailedDuration(diff)} needed` : undefined,
      detailedRemainingText: formatDetailedDuration(remaining),
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 7. Uploads (Torrent count)
  if (requirements.uploads != null) {
    const required = requirements.uploads;
    const current = currentStats.uploads ?? 0;
    const diff = progressionDiff?.uploads;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "uploads",
      label: "Uploads",
      requiredText: `${required.toLocaleString()} uploads`,
      valueText: `${required.toLocaleString()}`,
      badgeText: `Uploads: ${required.toLocaleString()}`,
      currentText: `${current.toLocaleString()}`,
      remainingText: `${remaining.toLocaleString()}`,
      diffText: diff != null && diff > 0 ? `${diff.toLocaleString()} more needed` : undefined,
      detailedCurrentText: `${current.toLocaleString()} uploads`,
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 8. Bonus Points
  if (requirements.bonus_points != null) {
    const required = requirements.bonus_points;
    const current = currentStats.bonusPoints ?? 0;
    const diff = progressionDiff?.bonus_points;
    const isMet = diff == null && current >= required;
    const pct = required > 0 ? Math.min(100, Math.max(0, (current / required) * 100)) : 100;
    const remaining = diff != null && diff > 0 ? diff : Math.max(0, required - current);
    items.push({
      key: "bonus_points",
      label: "Bonus Points",
      requiredText: `${required.toLocaleString()} BP`,
      valueText: `${required.toLocaleString()} BP`,
      badgeText: `Bonus: ${required.toLocaleString()} BP`,
      currentText: `${current.toLocaleString()} BP`,
      remainingText: `${remaining.toLocaleString()} BP`,
      diffText: diff != null && diff > 0 ? `+${diff.toLocaleString()} BP needed` : undefined,
      detailedCurrentText: `${current.toLocaleString()} BP`,
      isMet,
      progressPct: Math.round(pct),
    });
  }

  // 9. Custom Metrics (e.g. adoptions, titlesUploaded)
  if (requirements.custom) {
    for (const [k, v] of Object.entries(requirements.custom)) {
      const def = currentStats.customMetricDefs?.[k];
      const type = def?.type;
      const fmt = (n: number) => formatCustomMetricValue(n, type, unitSystem);
      const requiredNum = typeof v === "number" ? v : 0;
      const currentVal = currentStats.customMetrics?.[k];
      const hasCurrent = typeof currentVal === "number";
      const currentNum = hasCurrent ? currentVal : 0;
      const diffVal = progressionDiff?.custom?.[k];
      const diffNum = typeof diffVal === "number" ? diffVal : undefined;
      const isMet = diffNum == null && currentNum >= requiredNum;
      const pct = requiredNum > 0 ? Math.min(100, Math.max(0, (currentNum / requiredNum) * 100)) : 100;
      const label = customMetricLabel(k, def);
      const remaining = diffNum != null && diffNum > 0 ? diffNum : Math.max(0, requiredNum - currentNum);
      const currentText = hasCurrent ? fmt(currentNum) : "Not reported yet";

      items.push({
        key: `custom_${k}`,
        label,
        requiredText: fmt(requiredNum),
        valueText: fmt(requiredNum),
        badgeText: `${label}: ${fmt(requiredNum)}`,
        currentText,
        remainingText: fmt(remaining),
        diffText: diffNum != null && diffNum > 0 ? `${fmt(diffNum)} needed` : undefined,
        detailedCurrentText: currentText,
        isMet,
        progressPct: Math.round(pct),
        icon: def?.icon,
      });
    }
  }

  return items;
}
