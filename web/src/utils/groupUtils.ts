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
