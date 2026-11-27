import type { Target, Unlock } from "../types/tracker";

export interface GroupTypeInfo {
  isSpecial: boolean;
  title: string;
  badge: string;
  note?: string;
}

/**
 * Returns structured classification for groups that deviate from standard ladder progression,
 * such as purchasable ranks (e.g. MAM VIP), staff groups, or custom-noted groups.
 */
export function getGroupTypeInfo(group?: { type?: string; note?: string; tier?: number } | null): GroupTypeInfo | null {
  if (!group) return null;
  const rawType = group.type?.trim().toLowerCase();
  const isPurchasable = rawType === "purchasable" || rawType === "special";
  if (isPurchasable) {
    return {
      isSpecial: true,
      title: "Purchasable",
      badge: "Purchasable",
      note: group.note || "Purchasable with bonus points",
    };
  }
  if (rawType) {
    const capitalized = rawType.charAt(0).toUpperCase() + rawType.slice(1);
    return {
      isSpecial: true,
      title: capitalized,
      badge: capitalized,
      note: group.note || `${capitalized} rank requirements`,
    };
  }
  if (group.note) {
    return {
      isSpecial: true,
      title: "Special",
      badge: "Special",
      note: group.note,
    };
  }
  return null;
}

/**
 * The perks in `to` that `from` doesn't already give. Groups list their perks in full,
 * so a perk counts as new unless `from` has the same one with the same count and terms.
 * Passing the groups the other way round gives the perks a demotion takes away.
 */
export function newPerks(from: readonly Unlock[] | undefined, to: readonly Unlock[] | undefined): Unlock[] {
  const had = from ?? [];
  return (to ?? []).filter(
    (u) =>
      !had.some(
        (h) => h.type === u.type && (h.count ?? null) === (u.count ?? null) && !!h.one_time === !!u.one_time
      )
  );
}

/**
 * The rank target to work towards: the lowest-tier user_group target that isn't completed
 * and names one of `groups`. Completed targets stay targets, but there's nothing left to chase.
 */
export function activeGroupTarget(
  targets: readonly Target[] | undefined,
  groups: readonly { name: string; tier: number }[]
): Target | null {
  let best: Target | null = null;
  let bestTier = Infinity;
  for (const t of targets ?? []) {
    if (t.target_type !== "user_group" || t.is_completed) continue;
    const group = groups.find((g) => g.name === t.target_ref);
    if (group && group.tier < bestTier) {
      best = t;
      bestTier = group.tier;
    }
  }
  return best;
}
