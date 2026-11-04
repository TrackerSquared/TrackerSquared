import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    DEFAULT_ROUTE_FILTERS,
    routeFiltersToParams,
    joinableFiltersToParams,
    routeFiltersFromParams,
    applyRouteFiltersToParams,
    hasFilterParams,
    countActiveFilters,
    routeFiltersFromJSON,
    describeRouteFilters,
} from "./pathwayFilters.ts";

describe("route filter params", () => {
    it("leaves defaults out", () => {
        assert.equal(routeFiltersToParams(DEFAULT_ROUTE_FILTERS).toString(), "");
    });

    it("writes the backend's param names, sorted so cache keys are stable", () => {
        const params = routeFiltersToParams({
            exclude: ["upload", "bonus_points"],
            activeOnly: true,
            inviteForumsOnly: true,
            avoid: ["RED", "BTN"],
        });
        assert.equal(params.get("exclude"), "bonus_points,upload");
        assert.equal(params.get("active"), "true");
        assert.equal(params.get("invite_forums_only"), "true");
        assert.equal(params.get("avoid"), "BTN,RED");
    });

    it("only sends what joinable accepts", () => {
        const params = joinableFiltersToParams({ activeOnly: true, inviteForumsOnly: false });
        assert.equal(params.toString(), "active=true");
    });

    it("round-trips through the URL", () => {
        const filters = { exclude: ["manual" as const], activeOnly: true, inviteForumsOnly: false, avoid: ["LST"] };
        assert.deepEqual(routeFiltersFromParams(routeFiltersToParams(filters)), filters);
    });

    it("drops values that make no sense", () => {
        const filters = routeFiltersFromParams(new URLSearchParams("exclude=upload,nope&active=yes&avoid=A,,A"));
        assert.deepEqual(filters, { ...DEFAULT_ROUTE_FILTERS, exclude: ["upload"], avoid: ["A"] });
    });

    it("keeps unrelated params when applying filters", () => {
        const next = applyRouteFiltersToParams(new URLSearchParams("tab=search&to=Aither&active=true"), {
            ...DEFAULT_ROUTE_FILTERS,
            inviteForumsOnly: true,
        });
        assert.equal(next.get("to"), "Aither");
        assert.equal(next.get("tab"), "search");
        assert.equal(next.has("active"), false);
        assert.equal(next.get("invite_forums_only"), "true");
    });

    it("detects filter params", () => {
        assert.equal(hasFilterParams(new URLSearchParams("to=Aither")), false);
        assert.equal(hasFilterParams(new URLSearchParams("to=Aither&avoid=X")), true);
    });

    it("counts active filters", () => {
        assert.equal(countActiveFilters(DEFAULT_ROUTE_FILTERS), 0);
        assert.equal(countActiveFilters({ ...DEFAULT_ROUTE_FILTERS, exclude: ["upload", "seedsize"], activeOnly: true }), 3);
    });
});

describe("routeFiltersFromJSON", () => {
    it("returns null for missing or broken JSON", () => {
        assert.equal(routeFiltersFromJSON(null), null);
        assert.equal(routeFiltersFromJSON("{"), null);
        assert.equal(routeFiltersFromJSON("3"), null);
    });

    it("keeps valid fields and drops the rest", () => {
        const filters = routeFiltersFromJSON(JSON.stringify({ exclude: ["upload", "x", 3], activeOnly: true, avoid: ["A", 2] }));
        assert.deepEqual(filters, { ...DEFAULT_ROUTE_FILTERS, exclude: ["upload"], activeOnly: true, avoid: ["A"] });
    });
});

describe("describeRouteFilters", () => {
    it("says nothing for the defaults", () => {
        assert.deepEqual(describeRouteFilters(DEFAULT_ROUTE_FILTERS), []);
    });

    it("describes each filter in use", () => {
        assert.deepEqual(
            describeRouteFilters({ exclude: ["uploads", "manual"], activeOnly: true, inviteForumsOnly: true, avoid: ["RED", "OPS"] }),
            [
                "Avoiding uploads, manual check",
                "Open threads only",
                "Only from trackers where you have invite forum access",
                "Not through RED, OPS",
            ]
        );
    });
});
