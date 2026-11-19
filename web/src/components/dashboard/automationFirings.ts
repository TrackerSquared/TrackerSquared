import type { Automation } from "../../types/automation";

export interface Firing {
  automation: Automation;
  trackerSlug: string;
  at: Date;
}

// Each automation's last run on each tracker, newest first. Links that have
// never run carry Go's zero time ("0001-01-01…") and are left out.
export function recentFirings(automations: Automation[], limit = Infinity): Firing[] {
  const firings: Firing[] = [];
  for (const automation of automations) {
    for (const link of automation.trackers ?? []) {
      if (!link.last_triggered || link.last_triggered.startsWith("0001-01-01")) continue;
      const at = new Date(link.last_triggered);
      if (isNaN(at.getTime())) continue;
      firings.push({ automation, trackerSlug: link.tracker_slug, at });
    }
  }
  return firings.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

// How long until an automation can fire again on that tracker (ms): its
// cooldown runs from its last run there. 0 means ready; null means it has no
// cooldown.
export function cooldownLeft(firing: Firing, now: number = Date.now()): number | null {
  const cooldownMs = firing.automation.cooldown_seconds * 1000;
  if (cooldownMs <= 0) return null;
  return Math.max(0, firing.at.getTime() + cooldownMs - now);
}

export interface AutomationStats {
  // Runs in the last 24 hours, one per automation and tracker at most.
  firedLastDay: number;
  // Automation and tracker pairs still in their cooldown.
  coolingDown: number;
  enabled: number;
  total: number;
}

// The figures for the short, summary form of the automations tile.
export function automationStats(automations: Automation[], firings: Firing[], now: number = Date.now()): AutomationStats {
  return {
    firedLastDay: firings.filter((f) => now - f.at.getTime() <= 86400_000).length,
    coolingDown: firings.filter((f) => f.automation.is_enabled && (cooldownLeft(f, now) ?? 0) > 0).length,
    enabled: automations.filter((a) => a.is_enabled).length,
    total: automations.length,
  };
}
