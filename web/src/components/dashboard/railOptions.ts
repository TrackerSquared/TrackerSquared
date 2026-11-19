import type { Tracker } from "../../types/tracker";

// The tracker rail's options: the order trackers appear in, most wanted first.
// Stored as `order: [trackerSlug, ...]`.

export interface RailOptions {
  order: string[];
}

export function parseRailOptions(raw: Record<string, unknown> | undefined): RailOptions {
  const stored = Array.isArray(raw?.order) ? raw.order : [];
  const seen = new Set<string>();
  const order: string[] = [];
  // An order saved before trackers were keyed by slug holds numbers; those are
  // skipped, so the rail falls back to its default order.
  for (const slug of stored) {
    if (typeof slug !== "string" || slug === "" || seen.has(slug)) continue;
    seen.add(slug);
    order.push(slug);
  }
  return { order };
}

// Puts items in the chosen order. Ones the order doesn't mention (new
// trackers, or none chosen yet) follow, in the order given.
export function orderTrackers<T extends { tracker: Pick<Tracker, "slug"> }>(items: T[], order: string[]): T[] {
  const rank = new Map(order.map((slug, i) => [slug, i]));
  const ranked = items.filter((item) => rank.has(item.tracker.slug));
  const rest = items.filter((item) => !rank.has(item.tracker.slug));
  ranked.sort((a, b) => rank.get(a.tracker.slug)! - rank.get(b.tracker.slug)!);
  return [...ranked, ...rest];
}
