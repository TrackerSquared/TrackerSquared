import type { Tracker } from "../../types/tracker";

// The tracker rail's options: the order trackers appear in, most wanted first.
// Stored as `order: [trackerId, ...]`.

export interface RailOptions {
  order: number[];
}

export function parseRailOptions(raw: Record<string, unknown> | undefined): RailOptions {
  const stored = Array.isArray(raw?.order) ? raw.order : [];
  const seen = new Set<number>();
  const order: number[] = [];
  for (const id of stored) {
    if (typeof id !== "number" || !Number.isInteger(id) || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  return { order };
}

// Puts items in the chosen order. Ones the order doesn't mention (new
// trackers, or none chosen yet) follow, in the order given.
export function orderTrackers<T extends { tracker: Pick<Tracker, "id"> }>(items: T[], order: number[]): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  const ranked = items.filter((item) => rank.has(item.tracker.id));
  const rest = items.filter((item) => !rank.has(item.tracker.id));
  ranked.sort((a, b) => rank.get(a.tracker.id)! - rank.get(b.tracker.id)!);
  return [...ranked, ...rest];
}
