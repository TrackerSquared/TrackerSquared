import type { Automation } from "../../types/automation";

export interface Firing {
  automation: Automation;
  trackerId: number;
  at: Date;
}

// Each automation's last run on each tracker, newest first. Links that have
// never run carry Go's zero time ("0001-01-01…") and are left out.
export function recentFirings(automations: Automation[], limit: number): Firing[] {
  const firings: Firing[] = [];
  for (const automation of automations) {
    for (const link of automation.trackers ?? []) {
      if (!link.last_triggered || link.last_triggered.startsWith("0001-01-01")) continue;
      const at = new Date(link.last_triggered);
      if (isNaN(at.getTime())) continue;
      firings.push({ automation, trackerId: link.tracker_id, at });
    }
  }
  return firings.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}
