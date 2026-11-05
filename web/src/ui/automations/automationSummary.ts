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

// The newest run across the automation's trackers, or null if it has never
// run. Links that have never run carry Go's zero time ("0001-01-01…").
export function lastRun(automation: Automation): Date | null {
  let latest: Date | null = null;
  for (const link of automation.trackers ?? []) {
    if (!link.last_triggered || link.last_triggered.startsWith("0001-01-01")) continue;
    const at = new Date(link.last_triggered);
    if (isNaN(at.getTime())) continue;
    if (!latest || at > latest) latest = at;
  }
  return latest;
}
