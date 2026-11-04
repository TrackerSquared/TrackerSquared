import type { Milestone, Requirements, UserGroup } from "./tracker";

// Tracker Pathways: official invite routes between trackers, from the
// trackerpathways dataset. Every string here comes from third-party data, so
// render it as plain text only.

export interface PathwayInfo {
    abbr: string;
    description: string;
    type: string; // comma-separated, e.g. "Movie, TV"
    country: string;
    birthdate: string; // free text, usually a year
}

export interface PathwayTracker {
    name: string;
    info: PathwayInfo;
    is_member: boolean;
    has_invite_forums: boolean;
    num_routes_out: number;
    num_routes_in: number;
}

export interface PathwayTrackerDetail {
    name: string;
    info: PathwayInfo;
    // The classes and milestones that unlock the invite forums: the lowest
    // class per track from our definition, or the dataset's own list.
    invite_groups: UserGroup[];
    invite_milestones?: Milestone[];
    // Your progress on those, when you're a member.
    invite_progression?: InviteProgression;
    is_member: boolean;
    has_invite_forums: boolean;
    routes_out: Route[];
    routes_in: Route[];
}

// "yes" | "no" | "limited" | "closed" | "unknown", lowercased by the backend.
export type InviteActive = string;

export interface PathwayInvite {
    metric_requirements: Requirements;
    invite_forums?: boolean;
    active: InviteActive;
    updated: string; // e.g. "Apr 2026"
    text: string;
}

export interface PathwayProgression {
    remaining: Requirements;
    is_met: boolean;
    failed_to_check?: string[];
}

export interface PathwayGroupProgression extends UserGroup, PathwayProgression {
    // The class's requirements are met but the user hasn't been promoted yet.
    is_eligible?: boolean;
}

export interface PathwayMilestoneProgression extends Milestone, PathwayProgression {}

export interface InviteProgression {
    groups: PathwayGroupProgression[];
    milestones: PathwayMilestoneProgression[];
}

export interface RouteProgression {
    progress: PathwayProgression;
    group_progression: PathwayGroupProgression[];
    // The invite's requirements are met and a class it needs is held.
    is_met: boolean;
    // Only manual checks are left: everything measurable is met and a class
    // it needs is held.
    is_manual_only: boolean;
}

export interface Route {
    from: string;
    to: string;
    invite: PathwayInvite;
    // Hours of account age. Within a FullRoute it is the running total up to
    // and including this hop.
    cost: number;
    required_groups: UserGroup[] | null;
    // Set when the user is a member of `from`.
    progress: RouteProgression | null;
}

export interface FullRoute {
    routes: Route[];
    total_cost: number; // hours
}

export interface PathwaysStatus {
    generated_at: string;
}

// Requirement keys the planner can avoid. Mirrors Requirements.Needs on the
// backend, plus "manual" for manual checks.
export type ExcludableKey =
    | "upload"
    | "uploads"
    | "seedsize"
    | "seeding"
    | "bonus_points"
    | "ratio"
    | "download"
    | "average_seedtime"
    | "manual";

export interface RouteFilters {
    exclude: ExcludableKey[];
    activeOnly: boolean;
    inviteForumsOnly: boolean;
    avoid: string[];
}
