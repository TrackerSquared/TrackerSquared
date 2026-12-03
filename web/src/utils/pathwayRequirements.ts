import type { Requirements } from "../types/tracker.ts";
import type { UnitSystemOption } from "../types/settings.ts";
import type { FullRoute, Route } from "../types/pathways.ts";
import { bytesToString, formatDuration } from "./format.ts";

// Display helpers for Tracker Pathways requirements and routes. Everything here
// is pure so the page components stay thin and these stay testable.

export const MANUAL_PREFIX = "manual:";

// met: done. unmet: something left to do. unknown: the backend couldn't check
// it (missing data). manual: only the user can check it. required: no progress
// to compare against, so it's just a requirement.
export type ItemState = "met" | "unmet" | "unknown" | "manual" | "required";

export interface RequirementLeaf {
    kind: "metric" | "class" | "custom" | "manual";
    key: string; // requirement key, e.g. "upload", "user_group", "custom.proofs"
    label: string;
    requiredText: string;
    remainingText?: string;
    state: ItemState;
}

export interface RequirementAnyOf {
    kind: "any_of";
    key: string;
    options: RequirementItem[][];
    state: ItemState;
}

export type RequirementItem = RequirementLeaf | RequirementAnyOf;

// What the user has left, from a route's progress. Leave it out to list the
// requirements without any progress.
export interface EvalContext {
    remaining?: Requirements;
    failed?: readonly string[];
    metGroups?: ReadonlySet<string>;
}

type MetricFormat = "bytes" | "duration" | "count" | "ratio";

interface MetricDef {
    key: keyof Requirements;
    failedKey: string; // the key the evaluator uses in failed_to_check
    label: string;
    format: MetricFormat;
    prefix?: string;
}

// Display order of the standard metrics.
const METRICS: MetricDef[] = [
    { key: "account_age", failedKey: "account_age", label: "Account age", format: "duration" },
    { key: "upload", failedKey: "upload", label: "Upload", format: "bytes" },
    { key: "download", failedKey: "download", label: "Download", format: "bytes" },
    { key: "seedsize", failedKey: "seedsize", label: "Seedsize", format: "bytes" },
    { key: "ratio", failedKey: "ratio", label: "Ratio", format: "ratio", prefix: "≥ " },
    { key: "max_ratio", failedKey: "max_ratio", label: "Max ratio", format: "ratio", prefix: "≤ " },
    { key: "average_seedtime", failedKey: "average_seedtime", label: "Avg seedtime", format: "duration" },
    { key: "uploads", failedKey: "uploads", label: "Torrent uploads", format: "count" },
    { key: "seeding", failedKey: "seeding", label: "Seeding", format: "count" },
    { key: "snatched", failedKey: "snatched", label: "Snatches", format: "count" },
    { key: "bonus_points", failedKey: "bonus_points", label: "Bonus points", format: "count" },
];

function formatValue(value: number, format: MetricFormat, unitSystem?: UnitSystemOption): string {
    switch (format) {
        case "bytes":
            return bytesToString(value, unitSystem);
        case "duration":
            return formatDuration(value);
        case "ratio":
            return value.toFixed(2);
        case "count":
            return Math.ceil(value).toLocaleString("en-GB");
    }
}

function isManualKey(key: string): boolean {
    return key.startsWith(MANUAL_PREFIX);
}

function combineStates(states: ItemState[]): ItemState {
    if (states.length === 0) return "met";
    if (states.includes("required")) return "required";
    if (states.includes("unmet")) return "unmet";
    if (states.includes("unknown")) return "unknown";
    if (states.includes("manual")) return "manual";
    return "met";
}

// The state of an "any of" group: the best of its options.
function bestState(states: ItemState[]): ItemState {
    const order: ItemState[] = ["met", "manual", "unknown", "unmet", "required"];
    for (const s of order) {
        if (states.includes(s)) return s;
    }
    return "required";
}

export function itemsState(items: RequirementItem[]): ItemState {
    return combineStates(items.map((i) => i.state));
}

/**
 * Turns a requirements tree into display items. `all_of` is flattened into the
 * list, `any_of` becomes a group of options, `user_group` a class item and
 * `custom` keys starting with "manual:" become things to check yourself.
 */
export function flattenRequirements(
    req: Requirements | undefined | null,
    ctx?: EvalContext | null,
    unitSystem?: UnitSystemOption
): RequirementItem[] {
    if (!req) return [];
    const items: RequirementItem[] = [];
    const failed = new Set(ctx?.failed ?? []);
    const remaining = ctx?.remaining ?? {};

    for (const m of METRICS) {
        const required = req[m.key];
        if (typeof required !== "number") continue;
        const left = remaining[m.key];
        let state: ItemState = "required";
        let remainingText: string | undefined;
        if (ctx) {
            if (failed.has(m.failedKey)) {
                state = "unknown";
            } else if (typeof left === "number") {
                state = "unmet";
                remainingText = `${formatValue(left, m.format, unitSystem)} to go`;
            } else {
                state = "met";
            }
        }
        items.push({
            kind: "metric",
            key: m.key,
            label: m.label,
            requiredText: `${m.prefix ?? ""}${formatValue(required, m.format, unitSystem)}`,
            remainingText,
            state,
        });
    }

    if (req.user_group) {
        let state: ItemState = "required";
        if (ctx) {
            if (ctx.metGroups?.has(req.user_group)) state = "met";
            else if (failed.has("user_group")) state = "unknown";
            else state = "unmet";
        }
        items.push({
            kind: "class",
            key: "user_group",
            label: "Class",
            requiredText: req.user_group,
            state,
        });
    }

    for (const [key, value] of Object.entries(req.custom ?? {})) {
        const failedKey = `custom.${key}`;
        if (isManualKey(key)) {
            items.push({
                kind: "manual",
                key: failedKey,
                label: key.slice(MANUAL_PREFIX.length).trim(),
                requiredText: "",
                state: ctx ? "manual" : "required",
            });
            continue;
        }
        const left = remaining.custom?.[key];
        let state: ItemState = "required";
        let remainingText: string | undefined;
        if (ctx) {
            if (failed.has(failedKey)) {
                state = "unknown";
            } else if (left != null) {
                state = "unmet";
                remainingText = `${String(left)} to go`;
            } else {
                state = "met";
            }
        }
        items.push({
            kind: "custom",
            key: failedKey,
            label: key,
            requiredText: String(value),
            remainingText,
            state,
        });
    }

    (req.all_of ?? []).forEach((child, i) => {
        const childCtx = ctx ? { ...ctx, remaining: remaining.all_of?.[i] ?? {} } : null;
        items.push(...flattenRequirements(child, childCtx, unitSystem));
    });

    if (req.any_of && req.any_of.length > 0) {
        const options = req.any_of.map((child, i) => {
            const childCtx = ctx ? { ...ctx, remaining: remaining.any_of?.[i] ?? {} } : null;
            return flattenRequirements(child, childCtx, unitSystem);
        });
        // A single option is just a requirement.
        if (options.length === 1) {
            items.push(...options[0]);
        } else {
            items.push({
                kind: "any_of",
                key: `any_of.${items.length}`,
                options,
                state: ctx ? bestState(options.map(itemsState)) : "required",
            });
        }
    }

    return items;
}

function isOnlyClass(req: Requirements): boolean {
    return Boolean(req.user_group) && isRequirementsEmpty({ ...req, user_group: undefined });
}

/**
 * Removes class requirements from an invite's requirements, for showing next
 * to the route's required classes so they aren't listed twice. An "any of" is
 * only removed when every option is just a class; "class X or 10 TiB upload"
 * is kept whole, since dropping the class would make the upload look required.
 */
export function withoutClassRequirements(req: Requirements): Requirements {
    const out: Requirements = { ...req, user_group: undefined };
    if (req.any_of && req.any_of.length > 0 && req.any_of.every(isOnlyClass)) {
        out.any_of = undefined;
    }
    if (req.all_of) out.all_of = req.all_of.map(withoutClassRequirements);
    return out;
}

// Counts the things still to do: unmet items, plus the ones that can't be
// checked. An "any of" group counts once.
export function countOutstanding(items: RequirementItem[]): number {
    return items.filter((i) => i.state === "unmet" || i.state === "unknown" || i.state === "manual").length;
}

// How many things are left before this invite can be used: the invite's own
// outstanding items, plus one if the class isn't held yet. Zero without
// progress, since there's nothing to compare against.
export function routeOutstanding(route: Route): number {
    if (!route.progress) return 0;
    const hasClasses = (route.required_groups ?? []).length > 0;
    const req = hasClasses ? withoutClassRequirements(route.invite.metric_requirements) : route.invite.metric_requirements;
    return countOutstanding(flattenRequirements(req, inviteContext(route))) + (isClassMet(route) ? 0 : 1);
}

// The manual checks among the items, including inside "any of" groups.
export function manualChecks(items: RequirementItem[]): RequirementLeaf[] {
    return items.flatMap((item) => {
        if (item.kind === "any_of") return item.options.flatMap(manualChecks);
        return item.kind === "manual" ? [item] : [];
    });
}

// Builds the evaluation context for a route's invite requirements.
export function inviteContext(route: Route): EvalContext | null {
    const p = route.progress;
    if (!p) return null;
    return {
        remaining: p.progress.remaining,
        failed: p.progress.failed_to_check ?? [],
        metGroups: metGroups(route),
    };
}

export function metGroups(route: Route): Set<string> {
    const names = new Set<string>();
    for (const g of route.progress?.group_progression ?? []) {
        if (g.is_met) names.add(g.name);
    }
    return names;
}

// Whether the user holds one of the classes the route needs. A route with no
// class requirement counts as held.
export function isClassMet(route: Route): boolean {
    const groups = route.required_groups ?? [];
    if (groups.length === 0) return true;
    return (route.progress?.group_progression ?? []).some((g) => g.is_met);
}

function isRequirementsEmpty(req: Requirements | undefined | null): boolean {
    if (!req) return true;
    for (const m of METRICS) {
        if (req[m.key] != null) return false;
    }
    if (req.user_group) return false;
    if (req.custom && Object.keys(req.custom).length > 0) return false;
    if ((req.any_of ?? []).some((r) => !isRequirementsEmpty(r))) return false;
    if ((req.all_of ?? []).some((r) => !isRequirementsEmpty(r))) return false;
    return true;
}

export type ThreadState = "open" | "limited" | "closed" | "unknown";

// Whether an invite thread is taking applications, from the dataset's
// `active` field ("yes", "no", "limited", "closed" or "unknown").
export function threadState(active: string | undefined | null): ThreadState {
    switch ((active ?? "").toLowerCase()) {
        case "yes":
            return "open";
        case "limited":
            return "limited";
        case "no":
        case "closed":
            return "closed";
        default:
            return "unknown";
    }
}

export type RouteStatus ="ready" | "manual" | "blocked" | "in_progress" | "unknown";

// The status of a single hop from a tracker the user is in.
export function routeStatus(route: Route): RouteStatus {
    const p = route.progress;
    if (!p) return "unknown";
    if (p.is_met) return "ready";
    if (p.is_manual_only) return "manual";
    const failed = p.progress.failed_to_check ?? [];
    if (failed.some((f) => !f.startsWith(`custom.${MANUAL_PREFIX}`))) return "blocked";
    return "in_progress";
}

// The status of a whole route is the status of its first, personalised hop.
export function fullRouteStatus(route: FullRoute): RouteStatus {
    return route.routes.length > 0 ? routeStatus(route.routes[0]) : "unknown";
}

// Per-hop cost in hours. A FullRoute's hop costs are running totals.
export function hopCosts(route: FullRoute): number[] {
    let prev = 0;
    return route.routes.map((r) => {
        const cost = Math.max(0, r.cost - prev);
        prev = r.cost;
        return cost;
    });
}

export function hoursToDays(hours: number): number {
    if (!Number.isFinite(hours) || hours <= 0) return 0;
    return Math.ceil(hours / 24);
}

/**
 * Cost wording. Cost only counts account age, so a hop with no waiting but
 * other things left says so rather than looking free.
 */
export function formatCost(hours: number, outstanding = 0): string {
    const days = hoursToDays(hours);
    const left = outstanding > 0 ? ` · ${outstanding} ${outstanding === 1 ? "requirement" : "requirements"} left` : "";
    if (days === 0) return outstanding > 0 ? `0 days waiting${left}` : "No waiting";
    return `~${days} ${days === 1 ? "day" : "days"} of account age${left}`;
}

// Short form for summaries, e.g. "~42 days".
export function formatCostShort(hours: number): string {
    const days = hoursToDays(hours);
    if (days === 0) return "No waiting";
    return `~${days} ${days === 1 ? "day" : "days"}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Parses the dataset's "Apr 2026" style dates. Returns null if it can't.
export function parseUpdated(updated: string | undefined | null): Date | null {
    if (!updated) return null;
    const match = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(updated.trim());
    if (!match) return null;
    const month = MONTHS.indexOf(match[1].toLowerCase());
    if (month < 0) return null;
    return new Date(Date.UTC(Number(match[2]), month, 1));
}

// An invite thread not updated for more than 12 months.
export function isStale(updated: string | undefined | null, now: Date = new Date()): boolean {
    const date = parseUpdated(updated);
    if (!date) return false;
    const months = (now.getUTCFullYear() - date.getUTCFullYear()) * 12 + (now.getUTCMonth() - date.getUTCMonth());
    return months > 12;
}

const TYPE_ALIASES: Record<string, string> = {
    movies: "Movie",
    ebooks: "eBooks",
};

// Splits a dataset type string ("Movie, TV") into tidy categories.
export function parseTypes(type: string | undefined | null): string[] {
    if (!type) return [];
    const out: string[] = [];
    for (const raw of type.split(",")) {
        const t = raw.trim();
        if (!t) continue;
        const name = TYPE_ALIASES[t.toLowerCase()] ?? t;
        if (!out.includes(name)) out.push(name);
    }
    return out;
}
