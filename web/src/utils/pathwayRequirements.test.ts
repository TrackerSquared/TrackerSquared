import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FullRoute, Route } from "../types/pathways.ts";
import {
    flattenRequirements,
    countOutstanding,
    inviteContext,
    isClassMet,
    routeStatus,
    fullRouteStatus,
    hopCosts,
    hoursToDays,
    formatCost,
    formatCostShort,
    parseUpdated,
    isStale,
    parseTypes,
    withoutClassRequirements,
    routeOutstanding,
    manualChecks,
    threadState,
    type RequirementAnyOf,
} from "./pathwayRequirements.ts";

const TIB = 1024 ** 4;
const DAY = 86400;

function route(overrides: Partial<Route> = {}): Route {
    return {
        from: "LST",
        to: "Aither",
        invite: { metric_requirements: {}, active: "yes", updated: "Apr 2026", text: "" },
        cost: 0,
        required_groups: [],
        progress: null,
        ...overrides,
    };
}

describe("flattenRequirements", () => {
    it("returns nothing for empty or missing requirements", () => {
        assert.deepEqual(flattenRequirements(undefined), []);
        assert.deepEqual(flattenRequirements({}), []);
    });

    it("lists metrics as plain requirements without progress", () => {
        const items = flattenRequirements({ upload: TIB, ratio: 1.5, account_age: 365 * DAY }, null, "binary");
        assert.deepEqual(
            items.map((i) => [i.key, i.kind, i.state]),
            [
                ["account_age", "metric", "required"],
                ["upload", "metric", "required"],
                ["ratio", "metric", "required"],
            ]
        );
        const upload = items.find((i) => i.key === "upload");
        assert.equal(upload?.kind === "metric" && upload.requiredText, "1.00 TiB");
        const ratio = items.find((i) => i.key === "ratio");
        assert.equal(ratio?.kind === "metric" && ratio.requiredText, "≥ 1.50");
    });

    it("marks metrics met, unmet or unknown from the progress", () => {
        const items = flattenRequirements(
            { upload: 10 * TIB, ratio: 1, seedsize: TIB },
            { remaining: { upload: 2 * TIB }, failed: ["seedsize"] },
            "binary"
        );
        const byKey = Object.fromEntries(items.map((i) => [i.key, i]));
        assert.equal(byKey.upload.state, "unmet");
        assert.equal(byKey.upload.kind === "metric" && byKey.upload.remainingText, "2.00 TiB to go");
        assert.equal(byKey.ratio.state, "met");
        assert.equal(byKey.seedsize.state, "unknown");
    });

    it("uses the evaluator's 'snatched' key for snatches that can't be checked", () => {
        const [item] = flattenRequirements({ snatches: 5 }, { failed: ["snatched"] });
        assert.equal(item.state, "unknown");
    });

    it("turns user_group into a class item, met when the group is held", () => {
        const [held] = flattenRequirements({ user_group: "Ship" }, { metGroups: new Set(["Ship"]) });
        assert.equal(held.kind, "class");
        assert.equal(held.state, "met");
        const [notHeld] = flattenRequirements({ user_group: "Ship" }, { metGroups: new Set() });
        assert.equal(notHeld.state, "unmet");
        const [noProgress] = flattenRequirements({ user_group: "Ship" });
        assert.equal(noProgress.state, "required");
    });

    it("splits manual custom keys from measurable ones", () => {
        const items = flattenRequirements(
            { custom: { "manual:Profile link and screenshots": true, proofs: "3" } },
            { failed: ["custom.manual:Profile link and screenshots", "custom.proofs"] }
        );
        const manual = items.find((i) => i.kind === "manual");
        assert.equal(manual?.label, "Profile link and screenshots");
        assert.equal(manual?.state, "manual");
        const custom = items.find((i) => i.kind === "custom");
        assert.equal(custom?.label, "proofs");
        assert.equal(custom?.kind === "custom" && custom.requiredText, "3");
        assert.equal(custom?.state, "unknown");
    });

    it("shows remaining custom amounts", () => {
        const [item] = flattenRequirements({ custom: { adoptions: 20 } }, { remaining: { custom: { adoptions: 5 } } });
        assert.equal(item.state, "unmet");
        assert.equal(item.kind === "custom" && item.remainingText, "5 to go");
    });

    it("groups any_of options, met when one option is met", () => {
        const items = flattenRequirements(
            { any_of: [{ upload: 50 * TIB }, { seedsize: 20 * TIB }] },
            { remaining: { any_of: [{ upload: 10 * TIB }, {}] } }
        );
        assert.equal(items.length, 1);
        const group = items[0] as RequirementAnyOf;
        assert.equal(group.kind, "any_of");
        assert.equal(group.options.length, 2);
        assert.equal(group.options[0][0].state, "unmet");
        assert.equal(group.options[1][0].state, "met");
        assert.equal(group.state, "met");
    });

    it("any_of of classes is met when one class is held", () => {
        const items = flattenRequirements(
            { any_of: [{ user_group: "Leviathan" }, { user_group: "Ship" }] },
            { remaining: { any_of: [{}, {}] }, metGroups: new Set(["Ship"]) }
        );
        const group = items[0] as RequirementAnyOf;
        assert.equal(group.state, "met");
        assert.equal(group.options[0][0].state, "unmet");
    });

    it("any_of is unmet when no option is met", () => {
        const items = flattenRequirements(
            { any_of: [{ user_group: "Leviathan" }, { user_group: "Ship" }] },
            { remaining: { any_of: [{}, {}] }, metGroups: new Set() }
        );
        assert.equal(items[0].state, "unmet");
    });

    it("unwraps an any_of with a single option", () => {
        const items = flattenRequirements({ any_of: [{ uploads: 10 }] });
        assert.equal(items.length, 1);
        assert.equal(items[0].kind, "metric");
    });

    it("flattens all_of children with their own remaining", () => {
        const items = flattenRequirements(
            { all_of: [{ upload: TIB }, { ratio: 1 }] },
            { remaining: { all_of: [{ upload: TIB / 2 }, {}] } }
        );
        assert.deepEqual(
            items.map((i) => [i.key, i.state]),
            [
                ["upload", "unmet"],
                ["ratio", "met"],
            ]
        );
    });
});

describe("countOutstanding", () => {
    it("counts unmet, unknown and manual items", () => {
        const items = flattenRequirements(
            { upload: TIB, ratio: 1, seedsize: TIB, custom: { "manual:Screenshot": true } },
            { remaining: { upload: 1 }, failed: ["seedsize", "custom.manual:Screenshot"] }
        );
        assert.equal(countOutstanding(items), 3);
    });
});

describe("route status", () => {
    const ship = { name: "Ship", tier: 3, requirements: {} };

    it("is unknown without progress", () => {
        assert.equal(routeStatus(route()), "unknown");
        assert.equal(inviteContext(route()), null);
    });

    it("is ready when the backend says the route is met", () => {
        const r = route({
            required_groups: [ship],
            progress: {
                progress: { remaining: {}, is_met: true },
                group_progression: [{ ...ship, remaining: {}, is_met: true }],
                is_met: true,
                is_manual_only: false,
            },
        });
        assert.equal(isClassMet(r), true);
        assert.equal(routeStatus(r), "ready");
    });

    it("is not ready when the invite is met but the class isn't", () => {
        const r = route({
            required_groups: [ship],
            progress: {
                progress: { remaining: {}, is_met: true },
                group_progression: [{ ...ship, remaining: { upload: TIB }, is_met: false }],
                is_met: false,
                is_manual_only: false,
            },
        });
        assert.equal(isClassMet(r), false);
        assert.equal(routeStatus(r), "in_progress");
    });

    it("is manual when the backend says only manual checks are left", () => {
        // The unchecked manual key is in remaining as well as failed_to_check.
        const r = route({
            progress: {
                progress: {
                    remaining: { custom: { "manual:Screenshot": true } },
                    is_met: false,
                    failed_to_check: ["custom.manual:Screenshot"],
                },
                group_progression: [],
                is_met: false,
                is_manual_only: true,
            },
        });
        assert.equal(routeStatus(r), "manual");
    });

    it("is in progress when something measurable is left", () => {
        const r = route({
            progress: {
                progress: { remaining: { upload: TIB }, is_met: false, failed_to_check: ["custom.manual:Screenshot"] },
                group_progression: [],
                is_met: false,
                is_manual_only: false,
            },
        });
        assert.equal(routeStatus(r), "in_progress");
    });

    it("is blocked when a non-manual check failed", () => {
        const r = route({
            progress: {
                progress: { remaining: {}, is_met: false, failed_to_check: ["seedsize"] },
                group_progression: [],
                is_met: false,
                is_manual_only: false,
            },
        });
        assert.equal(routeStatus(r), "blocked");
    });

    it("uses the first hop for a full route", () => {
        const ready = route({ progress: { progress: { remaining: {}, is_met: true }, group_progression: [], is_met: true, is_manual_only: false } });
        assert.equal(fullRouteStatus({ routes: [ready, route({ from: "Aither", to: "HDB" })], total_cost: 0 }), "ready");
        assert.equal(fullRouteStatus({ routes: [], total_cost: 0 }), "unknown");
    });
});

describe("costs", () => {
    it("works out per-hop costs from running totals", () => {
        const full: FullRoute = {
            routes: [route({ cost: 24 }), route({ cost: 24 }), route({ cost: 24 * 31 })],
            total_cost: 24 * 31,
        };
        assert.deepEqual(hopCosts(full), [24, 0, 24 * 30]);
    });

    it("rounds hours up to whole days", () => {
        assert.equal(hoursToDays(0), 0);
        assert.equal(hoursToDays(-5), 0);
        assert.equal(hoursToDays(1), 1);
        assert.equal(hoursToDays(48), 2);
        assert.equal(hoursToDays(49), 3);
    });

    it("doesn't make a hop look free when requirements are left", () => {
        assert.equal(formatCost(0), "No waiting");
        assert.equal(formatCost(0, 2), "0 days waiting · 2 requirements left");
        assert.equal(formatCost(24), "~1 day of account age");
        assert.equal(formatCost(24 * 42, 1), "~42 days of account age · 1 requirement left");
        assert.equal(formatCostShort(24 * 42), "~42 days");
        assert.equal(formatCostShort(0), "No waiting");
    });
});

describe("dataset helpers", () => {
    it("parses 'Mon YYYY' dates", () => {
        assert.equal(parseUpdated("Apr 2026")?.toISOString(), "2026-04-01T00:00:00.000Z");
        assert.equal(parseUpdated("September 2025")?.toISOString(), "2025-09-01T00:00:00.000Z");
        assert.equal(parseUpdated(""), null);
        assert.equal(parseUpdated("soon"), null);
    });

    it("flags threads not updated for over a year", () => {
        const now = new Date(Date.UTC(2026, 9, 30));
        assert.equal(isStale("Oct 2025", now), false);
        assert.equal(isStale("Sep 2025", now), true);
        assert.equal(isStale("Nov 2024", now), true);
        assert.equal(isStale("garbage", now), false);
    });

    it("splits and tidies tracker types", () => {
        assert.deepEqual(parseTypes("Movie, TV"), ["Movie", "TV"]);
        assert.deepEqual(parseTypes("Movies,Movie , ,TV"), ["Movie", "TV"]);
        assert.deepEqual(parseTypes(""), []);
    });
});

describe("withoutClassRequirements", () => {
    it("drops a class and an any_of of classes", () => {
        const req = withoutClassRequirements({
            account_age: DAY,
            user_group: "Whale",
            any_of: [{ user_group: "Whale" }, { user_group: "Sailboat" }],
        });
        assert.deepEqual(flattenRequirements(req).map((i) => i.key), ["account_age"]);
    });

    it("keeps an any_of that mixes a class with other options", () => {
        const req = withoutClassRequirements({ any_of: [{ user_group: "Whale" }, { upload: TIB }] });
        assert.equal(flattenRequirements(req)[0].kind, "any_of");
    });

    it("strips classes inside all_of", () => {
        const req = withoutClassRequirements({ all_of: [{ user_group: "Ship", ratio: 1 }] });
        assert.deepEqual(flattenRequirements(req).map((i) => i.key), ["ratio"]);
    });
});

describe("routeOutstanding", () => {
    const whale = { name: "Whale", tier: 3, requirements: {} };

    it("is zero without progress", () => {
        assert.equal(routeOutstanding(route({ invite: { metric_requirements: { upload: TIB }, active: "yes", updated: "", text: "" } })), 0);
    });

    it("counts invite items left plus a missing class once", () => {
        const r = route({
            invite: { metric_requirements: { user_group: "Whale", account_age: DAY, upload: TIB }, active: "yes", updated: "", text: "" },
            required_groups: [whale],
            progress: {
                progress: { remaining: { account_age: 3600 }, is_met: false },
                group_progression: [{ ...whale, remaining: { upload: 1 }, is_met: false }],
                is_met: false,
                is_manual_only: false,
            },
        });
        assert.equal(routeOutstanding(r), 2);
    });

    it("still counts an eligible class until the promotion happens", () => {
        const r = route({
            invite: { metric_requirements: { user_group: "Whale" }, active: "yes", updated: "", text: "" },
            required_groups: [whale],
            progress: {
                progress: { remaining: {}, is_met: true },
                group_progression: [{ ...whale, remaining: {}, is_met: false, is_eligible: true }],
                is_met: false,
                is_manual_only: false,
            },
        });
        assert.equal(routeOutstanding(r), 1);
        assert.equal(routeStatus(r), "in_progress");
    });
});

describe("manualChecks", () => {
    it("finds manual items, including inside any_of", () => {
        const items = flattenRequirements({
            upload: TIB,
            custom: { "manual:Screenshot": true },
            any_of: [{ custom: { "manual:Interview": true } }, { ratio: 1 }],
        });
        assert.deepEqual(manualChecks(items).map((i) => i.label), ["Screenshot", "Interview"]);
    });
});

describe("threadState", () => {
    it("reads the dataset's active field, ignoring case", () => {
        assert.equal(threadState("yes"), "open");
        assert.equal(threadState("Limited"), "limited");
        assert.equal(threadState("no"), "closed");
        assert.equal(threadState("closed"), "closed");
    });

    it("treats anything else as unknown", () => {
        assert.equal(threadState("unknown"), "unknown");
        assert.equal(threadState(""), "unknown");
        assert.equal(threadState(undefined), "unknown");
        assert.equal(threadState("maybe"), "unknown");
    });
});
