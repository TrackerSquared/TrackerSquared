import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FullRoute, PathwayTracker, Route } from "../types/pathways.ts";
import {
    DEFAULT_DIRECTORY_FILTERS,
    indexByLowerName,
    filterDirectory,
    collectTypes,
    collectCountries,
    sortInvites,
    directoryFiltersFromParams,
    applyDirectoryFiltersToParams,
    groupJoinable,
    joinableRows,
    closedRoutesLast,
    legacyPathwaysPath,
    topJoinable,
    topRecruiters,
    findRoutePath,
} from "./pathwayDirectory.ts";

function tracker(name: string, overrides: Partial<PathwayTracker> = {}, info: Partial<PathwayTracker["info"]> = {}): PathwayTracker {
    return {
        name,
        info: { abbr: name.slice(0, 3).toUpperCase(), description: "", type: "General", country: "", birthdate: "", ...info },
        is_member: false,
        has_invite_forums: false,
        num_routes_out: 0,
        num_routes_in: 0,
        ...overrides,
    };
}

const trackers = [
    tracker("Aither", { num_routes_in: 5, num_routes_out: 10 }, { type: "Movie, TV" }),
    tracker("LST", { is_member: true, num_routes_out: 3 }, { type: "General", description: "Movies and TV" }),
    tracker("Redacted", { is_member: true, has_invite_forums: true, num_routes_in: 2 }, { type: "Music", abbr: "RED" }),
    tracker("HDSky", {}, { type: "Movies", country: "CN" }),
];

function names(list: PathwayTracker[]) {
    return list.map((t) => t.name);
}

describe("filterDirectory", () => {
    it("keeps everything with the defaults", () => {
        assert.equal(filterDirectory(trackers, DEFAULT_DIRECTORY_FILTERS).length, 4);
    });

    it("searches name, abbreviation, type and description", () => {
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, query: "red" })), ["Redacted"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, query: " music " })), ["Redacted"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, query: "tv" })), ["Aither", "LST"]);
    });

    it("filters by tidied type", () => {
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, type: "Movie" })), ["Aither", "HDSky"]);
    });

    it("filters by country, including no country", () => {
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, country: "CN" })), ["HDSky"]);
        assert.equal(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, country: "none" }).length, 3);
    });

    it("filters by membership, links and invite forums", () => {
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, membership: "member" })), ["LST", "Redacted"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, membership: "not_member" })), ["Aither", "HDSky"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, links: "reachable" })), ["Aither", "Redacted"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, links: "recruits" })), ["Aither", "LST"]);
        assert.deepEqual(names(filterDirectory(trackers, { ...DEFAULT_DIRECTORY_FILTERS, inviteForums: true })), ["Redacted"]);
    });
});

describe("collect values", () => {
    it("counts types, most common first", () => {
        assert.deepEqual(collectTypes(trackers), [
            { value: "Movie", count: 2 },
            { value: "General", count: 1 },
            { value: "Music", count: 1 },
            { value: "TV", count: 1 },
        ]);
    });

    it("ignores empty countries", () => {
        assert.deepEqual(collectCountries(trackers), [{ value: "CN", count: 1 }]);
    });
});

describe("sortInvites", () => {
    function route(to: string, cost: number, isMet?: boolean, active = "yes"): Route {
        return {
            from: "LST",
            to,
            invite: { metric_requirements: {}, active, updated: "", text: "" },
            cost,
            required_groups: [],
            progress: isMet == null ? null : { progress: { remaining: {}, is_met: isMet }, group_progression: [], is_met: isMet, is_manual_only: false },
        };
    }

    it("puts ready invites first, then by cost and name", () => {
        const sorted = sortInvites([route("Zed", 0), route("Beta", 10, false), route("Alpha", 10, false), route("Ready", 50, true)], "to");
        assert.deepEqual(
            sorted.map((r) => r.to),
            ["Ready", "Alpha", "Beta", "Zed"]
        );
    });

    it("puts closed threads after the rest", () => {
        const sorted = sortInvites([route("Closed", 0, false, "no"), route("Open", 50, false), route("Limited", 60, false, "limited")], "to");
        assert.deepEqual(
            sorted.map((r) => r.to),
            ["Open", "Limited", "Closed"]
        );
    });

    it("puts a closed thread last even when it's ready", () => {
        const sorted = sortInvites([route("ReadyClosed", 0, true, "closed"), route("New", 90), route("InProgress", 0, false)], "to");
        assert.deepEqual(
            sorted.map((r) => r.to),
            ["InProgress", "New", "ReadyClosed"]
        );
    });
});

describe("directory filter params", () => {
    it("round-trips through the URL and keeps other params", () => {
        const filters = { query: "red", type: "Music", country: "none", membership: "member" as const, links: "recruits" as const, inviteForums: true };
        const params = applyDirectoryFiltersToParams(new URLSearchParams("tab=browse"), filters);
        assert.equal(params.get("tab"), "browse");
        assert.deepEqual(directoryFiltersFromParams(params), filters);
    });

    it("leaves defaults out and ignores unknown values", () => {
        assert.equal(applyDirectoryFiltersToParams(new URLSearchParams(), DEFAULT_DIRECTORY_FILTERS).toString(), "");
        assert.deepEqual(directoryFiltersFromParams(new URLSearchParams("member=maybe&links=x")), DEFAULT_DIRECTORY_FILTERS);
    });
});

describe("groupJoinable", () => {
    const whale = { name: "Whale", tier: 3, requirements: {} };
    function joinable(from: string, to: string, kind: "ready" | "manual" | "no_class"): Route {
        return {
            from,
            to,
            invite: { metric_requirements: {}, active: "yes", updated: "", text: "" },
            cost: 0,
            required_groups: [whale],
            progress: {
                progress:
                    kind === "manual"
                        ? { remaining: {}, is_met: false, failed_to_check: ["custom.manual:Screenshot"] }
                        : { remaining: {}, is_met: true },
                group_progression: [{ ...whale, remaining: {}, is_met: kind !== "no_class" }],
                is_met: kind === "ready",
                is_manual_only: kind === "manual",
            },
        };
    }
    const byName = new Map(trackers.map((t) => [t.name, t]));
    const routes = [
        joinable("Redacted", "Aither", "ready"),
        joinable("LST", "Aither", "ready"),
        joinable("LST", "HDSky", "manual"),
        joinable("LST", "Redacted", "ready"),
        joinable("Redacted", "HDSky", "no_class"),
    ];

    it("groups ready and manual-only invites by destination", () => {
        const { ready, manual } = groupJoinable(routes, { byName, showMembers: false, type: "all" });
        assert.deepEqual(
            ready.map((g) => [g.to, g.routes.map((r) => r.from)]),
            [["Aither", ["LST", "Redacted"]]]
        );
        assert.deepEqual(manual.map((g) => g.to), ["HDSky"]);
    });

    it("lists a destination's closed threads last", () => {
        const closed = { ...joinable("Aither", "Redacted", "ready"), invite: { metric_requirements: {}, active: "closed", updated: "", text: "" } };
        const { ready } = groupJoinable([closed, joinable("LST", "Redacted", "ready")], { byName, showMembers: true, type: "all" });
        assert.deepEqual(ready[0].routes.map((r) => r.from), ["LST", "Aither"]);
    });

    it("leaves out invites whose class isn't held", () => {
        const { ready, manual } = groupJoinable([joinable("Redacted", "HDSky", "no_class")], { byName, showMembers: true, type: "all" });
        assert.equal(ready.length + manual.length, 0);
    });

    it("can include trackers you're in and filter by type", () => {
        assert.deepEqual(
            groupJoinable(routes, { byName, showMembers: true, type: "all" }).ready.map((g) => g.to),
            ["Aither", "Redacted"]
        );
        assert.deepEqual(
            groupJoinable(routes, { byName, showMembers: true, type: "Music" }).ready.map((g) => g.to),
            ["Redacted"]
        );
    });
});

describe("indexByLowerName", () => {
    const dataset = [{ name: "MyAnonamouse" }, { name: "seedpool" }, { name: "RetroFlix" }];
    const index = indexByLowerName(dataset);

    it("finds the dataset entry for a definition name with different capitalisation", () => {
        assert.equal(index.get("MyAnonaMouse".toLowerCase())?.name, "MyAnonamouse");
        assert.equal(index.get("Seedpool".toLowerCase())?.name, "seedpool");
        assert.equal(index.get("Retroflix".toLowerCase())?.name, "RetroFlix");
    });

    it("has nothing for a name that isn't in the dataset", () => {
        assert.equal(index.get("oprheus"), undefined);
    });

    it("keeps the first entry if two names only differ by case", () => {
        assert.equal(indexByLowerName([{ name: "Foo" }, { name: "FOO" }]).get("foo")?.name, "Foo");
    });
});

describe("topJoinable", () => {
    const byName = new Map(trackers.map((t) => [t.name, t]));
    const group = (to: string) => ({ to, routes: [] });

    it("puts destinations with the most routes out first, then sorts by name", () => {
        const groups = [group("HDSky"), group("Redacted"), group("LST"), group("Aither")];
        assert.deepEqual(
            topJoinable(groups, byName, 10).map((g) => g.to),
            ["Aither", "LST", "HDSky", "Redacted"]
        );
    });

    it("keeps only the first n", () => {
        assert.deepEqual(
            topJoinable([group("HDSky"), group("LST"), group("Aither")], byName, 2).map((g) => g.to),
            ["Aither", "LST"]
        );
    });

    it("counts a destination missing from the dataset as having no routes out", () => {
        assert.deepEqual(
            topJoinable([group("Unknown"), group("LST")], byName, 2).map((g) => g.to),
            ["LST", "Unknown"]
        );
    });
});

describe("topRecruiters", () => {
    it("lists trackers you're in by routes out, leaving out ones that recruit to none", () => {
        const list = [
            ...trackers,
            tracker("BTN", { is_member: true, num_routes_out: 3 }),
            tracker("PTP", { is_member: true, num_routes_out: 8 }),
        ];
        assert.deepEqual(names(topRecruiters(list, 5)), ["PTP", "BTN", "LST"]);
        assert.deepEqual(names(topRecruiters(list, 1)), ["PTP"]);
    });
});

describe("findRoutePath", () => {
    it("links to the route finder with the destination encoded", () => {
        assert.equal(findRoutePath("Aither & Co"), "/pathways/routes?to=Aither%20%26%20Co");
    });

    it("adds the tracker the route starts from", () => {
        assert.equal(findRoutePath("Great Poster Wall", "LST"), "/pathways/routes?to=Great%20Poster%20Wall&from=LST");
    });
});

describe("joinableRows", () => {
    const whale = { name: "Whale", tier: 3, requirements: {} };
    function invite(from: string, to: string, kind: "ready" | "manual" | "in_progress", active = "yes"): Route {
        return {
            from,
            to,
            invite: { metric_requirements: {}, active, updated: "", text: "" },
            cost: 0,
            required_groups: [whale],
            progress: {
                progress:
                    kind === "manual"
                        ? { remaining: {}, is_met: false, failed_to_check: ["custom.manual:Screenshot"] }
                        : { remaining: kind === "ready" ? {} : { upload: 10 }, is_met: kind === "ready" },
                group_progression: [{ ...whale, remaining: {}, is_met: true }],
                is_met: kind === "ready",
                is_manual_only: kind === "manual",
            },
        };
    }
    const list = [
        tracker("Aither", { num_routes_out: 10 }),
        tracker("HDSky", { num_routes_out: 20 }),
        tracker("BTN", { num_routes_out: 6 }),
        tracker("GPW", { num_routes_out: 1 }),
        tracker("LST", { is_member: true, num_routes_out: 3 }),
    ];
    const byName = new Map(list.map((t) => [t.name, t]));
    const opts = { byName, showMembers: false, type: "all", sort: "recruits" as const };

    it("gives one row per destination, ready if any of its invites is", () => {
        const rows = joinableRows([invite("LST", "Aither", "manual"), invite("RED", "Aither", "ready")], opts);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].status, "ready");
        assert.deepEqual(rows[0].routes.map((r) => r.from), ["RED", "LST"]);
    });

    it("leaves out invites still in progress and trackers you're in", () => {
        const rows = joinableRows([invite("LST", "BTN", "in_progress"), invite("RED", "LST", "ready")], opts);
        assert.deepEqual(rows, []);
    });

    it("puts manual-only rows after ready ones, and all-closed rows last", () => {
        const rows = joinableRows(
            [invite("LST", "HDSky", "manual"), invite("LST", "GPW", "ready"), invite("LST", "Aither", "ready", "closed"), invite("LST", "BTN", "ready")],
            opts
        );
        assert.deepEqual(rows.map((r) => r.to), ["BTN", "GPW", "HDSky", "Aither"]);
        assert.equal(rows[3].closed, true);
    });

    it("keeps a row with any open thread among the open rows, with its closed invite last", () => {
        const rows = joinableRows([invite("LST", "GPW", "ready", "closed"), invite("RED", "GPW", "ready")], opts);
        assert.equal(rows[0].closed, false);
        assert.deepEqual(rows[0].routes.map((r) => r.from), ["RED", "LST"]);
    });

    it("sorts by recruits, invites or name", () => {
        const routes = [invite("LST", "HDSky", "ready"), invite("LST", "BTN", "ready"), invite("LST", "GPW", "ready"), invite("RED", "GPW", "ready")];
        assert.deepEqual(joinableRows(routes, opts).map((r) => r.to), ["HDSky", "BTN", "GPW"]);
        assert.deepEqual(joinableRows(routes, { ...opts, sort: "invites" }).map((r) => r.to), ["GPW", "BTN", "HDSky"]);
        assert.deepEqual(joinableRows(routes, { ...opts, sort: "name" }).map((r) => r.to), ["BTN", "GPW", "HDSky"]);
    });
});

describe("closedRoutesLast", () => {
    function hop(from: string, to: string, active = "yes"): Route {
        return { from, to, invite: { metric_requirements: {}, active, updated: "", text: "" }, cost: 0, required_groups: [], progress: null };
    }
    const full = (...hops: Route[]): FullRoute => ({ routes: hops, total_cost: 0 });

    it("moves routes with a closed step last and keeps the rest in order", () => {
        const routes = [
            full(hop("LST", "GPW", "closed")),
            full(hop("RED", "OPS"), hop("OPS", "GPW", "no")),
            full(hop("BTN", "GPW")),
            full(hop("PTP", "GPW", "limited")),
        ];
        assert.deepEqual(
            closedRoutesLast(routes).map((r) => r.routes[0].from),
            ["BTN", "PTP", "LST", "RED"]
        );
    });
});

describe("legacyPathwaysPath", () => {
    const path = (query: string) => legacyPathwaysPath(new URLSearchParams(query));

    it("sends old tab links to their pages, keeping other params", () => {
        assert.equal(path("tab=joinable&type=Music"), "/pathways/joinable?type=Music");
        assert.equal(path("tab=browse"), "/pathways/browse");
        assert.equal(path("tab=search&active=true"), "/pathways/routes?active=true");
    });

    it("sends an old destination link to the route finder", () => {
        assert.equal(path("to=Great Poster Wall"), "/pathways/routes?to=Great%20Poster%20Wall");
    });

    it("leaves the dashboard alone", () => {
        assert.equal(path(""), null);
        assert.equal(path("tab=nonsense"), null);
    });
});
