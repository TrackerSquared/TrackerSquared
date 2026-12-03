import type { Automation, AutomationAction } from "../../types/automation";

export interface ActionGroup {
  type: string;
  count: number;
}

// How many actions of each kind, in the order each kind first appears.
export function groupActions(actions: AutomationAction[] | undefined): ActionGroup[] {
  const counts = new Map<string, number>();
  for (const action of actions ?? []) counts.set(action.action_type, (counts.get(action.action_type) ?? 0) + 1);
  return Array.from(counts, ([type, count]) => ({ type, count }));
}

// The newest run across the automation's trackers, or on just one tracker
// when trackerSlug is given, or null if it has never run there. Links that have
// never run carry Go's zero time ("0001-01-01…").
export function lastRun(automation: Automation, trackerSlug?: string): Date | null {
  let latest: Date | null = null;
  for (const link of automation.trackers ?? []) {
    if (trackerSlug != null && link.tracker_slug !== trackerSlug) continue;
    if (!link.last_triggered || link.last_triggered.startsWith("0001-01-01")) continue;
    const at = new Date(link.last_triggered);
    if (isNaN(at.getTime())) continue;
    if (!latest || at > latest) latest = at;
  }
  return latest;
}

// A comma-separated id list from an action payload, e.g. "3,7".
export function splitIds(raw: string | undefined): string[] {
  return (raw ?? "").split(",").filter(Boolean);
}

export type ProwlarrScope = "triggering_tracker" | "specific_trackers" | "specific_indexers";

// Which trackers or indexers a Prowlarr action works on. A tracker_slugs key,
// even an empty one, means specific trackers were chosen, so removing the
// last one doesn't quietly switch the action to the triggering tracker.
export function prowlarrScope(action: AutomationAction): ProwlarrScope {
  if (action.action_target === "set_indexer_active" || action.action_target === "set_sync_profile") {
    return "specific_indexers";
  }
  if ("tracker_slugs" in (action.action_payload ?? {})) return "specific_trackers";
  return "triggering_tracker";
}

// Moves a Prowlarr action saved before the list fields onto them: a single
// tracker_slug becomes tracker_slugs, and tracker_prowlarr_id becomes
// indexer_ids. The server now refuses the old fields, so an automation saved
// with them couldn't be saved again otherwise.
export function upgradeProwlarrPayload(action: AutomationAction): AutomationAction {
  if (action.action_type !== "prowlarr") return action;
  const payload = { ...(action.action_payload ?? {}) };
  if (action.action_target === "set_tracker_active" && "tracker_slug" in payload) {
    if (!("tracker_slugs" in payload)) payload.tracker_slugs = payload.tracker_slug;
    delete payload.tracker_slug;
  }
  if ("tracker_prowlarr_id" in payload) {
    if (!("indexer_ids" in payload)) payload.indexer_ids = payload.tracker_prowlarr_id;
    delete payload.tracker_prowlarr_id;
  }
  return { ...action, action_payload: payload };
}

// The first action that can't be saved as it stands, as a message for the
// editor, or null when they're all complete. Numbers count from 1.
export function actionProblem(actions: AutomationAction[]): string | null {
  for (const [i, action] of actions.entries()) {
    const n = i + 1;
    const payload = action.action_payload ?? {};
    if (action.action_type === "prowlarr") {
      const scope = prowlarrScope(action);
      if (scope === "specific_trackers" && splitIds(payload.tracker_slugs).length === 0) {
        return `Action ${n}: add at least one tracker.`;
      }
      if (scope === "specific_indexers" && splitIds(payload.indexer_ids).length === 0) {
        return `Action ${n}: add at least one indexer.`;
      }
    }
    if (action.action_type === "tracker" && !action.action_target) {
      return `Action ${n}: choose a tracker action.`;
    }
  }
  return null;
}
