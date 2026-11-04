import type { PathwayTrackerDetail } from "../types/pathways.ts";
import type { Requirements } from "../types/tracker.ts";
import type { EvalContext } from "./pathwayRequirements.ts";

// Where you stand with a tracker's invite forums: locked while you're a
// member without access, unlocked with it, or a preview if you're not in.
export type GateState = "locked" | "unlocked" | "preview";

export function gateState(detail: Pick<PathwayTrackerDetail, "is_member" | "has_invite_forums">): GateState {
    if (!detail.is_member) return "preview";
    return detail.has_invite_forums ? "unlocked" : "locked";
}

// One way to unlock a tracker's invite forums: reaching a class, or
// completing a milestone.
export interface UnlockOption {
    kind: "class" | "milestone";
    name: string;
    track?: string;
    requirements: Requirements | undefined;
    // Your progress, or null when you're not a member.
    progress: EvalContext | null;
    isMet: boolean;
    // A class whose requirements are met, waiting for the promotion.
    isEligible: boolean;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/**
 * The classes, then milestones, that unlock the invite forums, with your
 * progress when the backend sends it. Classes go lowest tier first; the
 * backend's order isn't stable, so everything is sorted here.
 */
export function unlockOptions(detail: Pick<PathwayTrackerDetail, "invite_groups" | "invite_milestones" | "invite_progression">): UnlockOption[] {
    const p = detail.invite_progression;
    const byTier = <T extends { tier: number; name: string }>(list: readonly T[]) => [...list].sort((a, b) => a.tier - b.tier || byName(a, b));

    const classes: UnlockOption[] = p
        ? byTier(p.groups).map((g) => ({
              kind: "class",
              name: g.name,
              track: g.track,
              requirements: g.requirements,
              progress: { remaining: g.remaining, failed: g.failed_to_check ?? [] },
              isMet: g.is_met,
              isEligible: g.is_eligible ?? false,
          }))
        : byTier(detail.invite_groups).map((g) => ({
              kind: "class",
              name: g.name,
              track: g.track,
              requirements: g.requirements,
              progress: null,
              isMet: false,
              isEligible: false,
          }));

    const milestones: UnlockOption[] = p
        ? p.milestones.map((m) => ({
              kind: "milestone",
              name: m.name,
              requirements: m.requirements,
              progress: { remaining: m.remaining, failed: m.failed_to_check ?? [] },
              isMet: m.is_met,
              isEligible: false,
          }))
        : (detail.invite_milestones ?? []).map((m) => ({
              kind: "milestone",
              name: m.name,
              requirements: m.requirements,
              progress: null,
              isMet: false,
              isEligible: false,
          }));
    milestones.sort(byName);

    return [...classes, ...milestones];
}
