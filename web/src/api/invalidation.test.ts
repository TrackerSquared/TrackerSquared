import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { QueryKey } from "@tanstack/react-query";
import { queryClient } from "../lib/queryClient.ts";
import { queryKeys as k } from "./queryKeys.ts";
import * as invalidation from "./invalidation.ts";

// A cached query for every key, so each test can see exactly which ones went stale.
const KEYS: Record<string, QueryKey> = {
    trackersList: k.trackers.list(),
    withStats: k.trackers.withStats({ range: "1w" }),
    t1Stats: k.tracker.stats(1, "1w"),
    t1Data: k.tracker.data(1, "1w"),
    t1Sources: k.tracker.sources(1),
    t1Actions: k.tracker.actions(1),
    t1Automations: k.tracker.automations(1),
    t1Progression: k.tracker.progression(1),
    t1GroupEvents: k.tracker.groupEvents(1),
    t1Targets: k.tracker.targets(1),
    t1Qui: k.tracker.qui(1),
    t1Credentials: k.tracker.credentials(1),
    t1Indexers: k.tracker.prowlarrIndexers(1),
    t1TrackerEvents: k.tracker.trackerEvents(1),
    t10Stats: k.tracker.stats(10, "1w"),
    t10Targets: k.tracker.targets(10),
    t10Automations: k.tracker.automations(10),
    t10Indexers: k.tracker.prowlarrIndexers(10),
    t10TrackerEvents: k.tracker.trackerEvents(10),
    automations: k.automations.list(),
    definitions: k.definitions.list(),
    targets: k.targets.list(),
    groupEvents: k.groupEvents.list(),
    trackerEvents: k.trackerEvents.list(),
    datapoints: k.datapoints.list({ limit: 50 }),
    datapointsCount: k.datapoints.count({}),
    fleet: k.datapoints.fleet("1w"),
    analyticsSources: k.analytics.sources({ range: "1w" }),
    analyticsTrends: k.analytics.trends({ range: "1w" }, "1d"),
    webhooks: k.webhooks.list(),
    settings: k.settings.general(),
    prowlarrStatus: k.prowlarr.status(),
    prowlarrIndexers: k.prowlarr.allIndexers(),
    prowlarrCandidates: k.prowlarr.importCandidates(),
    quiStatus: k.qui.status(),
    pathways: k.pathways.status(),
    apiKeys: k.auth.keys(),
    keyScopes: k.auth.keyScopes(),
};

function stale(): string[] {
    return Object.entries(KEYS)
        .filter(([, key]) => queryClient.getQueryState(key)?.isInvalidated)
        .map(([name]) => name)
        .sort();
}

const sorted = (names: string[]) => [...names].sort();

after(() => queryClient.clear());

beforeEach(() => {
    queryClient.clear();
    for (const key of Object.values(KEYS)) queryClient.setQueryData(key, "cached");
});

const DATA_FOR_T1 = ["t1Stats", "t1Data", "t1Progression", "t1GroupEvents", "t1Targets"];
const FLEET_DATA = ["withStats", "datapoints", "datapointsCount", "fleet", "analyticsSources", "analyticsTrends", "targets", "groupEvents"];

describe("invalidation", () => {
    it("keeps the data of the queries it marks stale", async () => {
        await invalidation.refreshAll();
        assert.equal(queryClient.getQueryData(KEYS.trackersList), "cached");
    });

    it("refreshAll marks everything stale", async () => {
        await invalidation.refreshAll();
        assert.deepEqual(stale(), sorted(Object.keys(KEYS)));
    });

    it("trackerAdded refreshes the tracker lists only", async () => {
        await invalidation.trackerAdded();
        assert.deepEqual(stale(), sorted(["trackersList", "withStats"]));
    });

    it("trackerChanged refreshes everything about that tracker and the fleet views showing it", async () => {
        await invalidation.trackerChanged(1);
        assert.deepEqual(
            stale(),
            sorted([
                "trackersList", "withStats",
                ...Object.keys(KEYS).filter((name) => name.startsWith("t1") && !name.startsWith("t10")),
                "targets", "groupEvents", "analyticsSources", "analyticsTrends",
            ]),
        );
    });

    it("trackerDeleted forgets the tracker and refreshes the fleet", async () => {
        await invalidation.trackerDeleted(1);
        assert.equal(queryClient.getQueryState(KEYS.t1Stats), undefined);
        assert.equal(queryClient.getQueryState(KEYS.t1Credentials), undefined);
        assert.equal(queryClient.getQueryState(KEYS.t10Stats)?.isInvalidated, false);
        assert.deepEqual(
            stale(),
            sorted(["trackersList", "withStats", "datapoints", "datapointsCount", "fleet", "analyticsSources", "analyticsTrends", "targets", "groupEvents", "trackerEvents", "apiKeys"]),
        );
    });

    it("dataPointsChanged refreshes what is computed from that tracker's data, and the fleet's", async () => {
        await invalidation.dataPointsChanged([1]);
        assert.deepEqual(stale(), sorted([...DATA_FOR_T1, ...FLEET_DATA]));
    });

    it("dataPointsChanged for every tracker reaches all of them", async () => {
        await invalidation.dataPointsChanged("all");
        assert.deepEqual(stale(), sorted([...DATA_FOR_T1, "t10Stats", "t10Targets", ...FLEET_DATA]));
    });

    it("sourcesChanged refreshes the tracker's sources and stats, and the lists", async () => {
        await invalidation.sourcesChanged([1]);
        assert.deepEqual(stale(), sorted(["t1Sources", "t1Stats", "trackersList", "withStats"]));
    });

    it("syncing one tracker covers the same ground as syncing them all, for that tracker", async () => {
        await invalidation.sourcesSynced([1]);
        const one = stale();
        assert.deepEqual(one, sorted(["trackersList", "t1Sources", ...DATA_FOR_T1, ...FLEET_DATA]));

        queryClient.clear();
        for (const key of Object.values(KEYS)) queryClient.setQueryData(key, "cached");
        await invalidation.sourcesSynced("all");
        assert.deepEqual(stale(), sorted([...one, "t10Stats", "t10Targets"]));
    });

    it("dataArrived from the server refreshes that tracker as a sync would, and no other", async () => {
        await invalidation.dataArrived([1]);
        assert.deepEqual(stale(), sorted(["trackersList", "t1Sources", ...DATA_FOR_T1, ...FLEET_DATA]));
    });

    it("trackerActionRan refreshes the tracker and its data", async () => {
        await invalidation.trackerActionRan(1);
        for (const name of ["trackersList", "t1Credentials", ...DATA_FOR_T1, ...FLEET_DATA]) {
            assert.ok(stale().includes(name), name);
        }
        assert.ok(!stale().includes("t10Stats"));
    });

    it("credentialsChanged refreshes that tracker's credentials only", async () => {
        await invalidation.credentialsChanged(1);
        assert.deepEqual(stale(), ["t1Credentials"]);
    });

    it("automationsChanged refreshes the automations and every tracker's links to them", async () => {
        await invalidation.automationsChanged();
        assert.deepEqual(stale(), sorted(["automations", "t1Automations", "t10Automations"]));
    });

    it("definitionsChanged refreshes the trackers, which carry their definition", async () => {
        await invalidation.definitionsChanged();
        assert.deepEqual(stale(), sorted(["definitions", "trackersList", "withStats"]));
    });

    it("webhooksChanged refreshes the webhooks only", async () => {
        await invalidation.webhooksChanged();
        assert.deepEqual(stale(), ["webhooks"]);
    });

    it("targetsChanged refreshes the fleet's targets and the named tracker's", async () => {
        await invalidation.targetsChanged([1]);
        assert.deepEqual(stale(), sorted(["targets", "t1Targets"]));
    });

    it("targetsChanged for every tracker reaches all of them", async () => {
        await invalidation.targetsChanged("all");
        assert.deepEqual(stale(), sorted(["targets", "t1Targets", "t10Targets"]));
    });

    it("groupEventsChanged refreshes the fleet's and every tracker's group events", async () => {
        await invalidation.groupEventsChanged();
        assert.deepEqual(stale(), sorted(["groupEvents", "t1GroupEvents"]));
    });

    it("trackerEventsChanged refreshes that tracker's freeleech events and the fleet's", async () => {
        await invalidation.trackerEventsChanged(1);
        assert.deepEqual(stale(), sorted(["t1TrackerEvents", "trackerEvents"]));
    });

    it("prowlarrIndexersChanged refreshes every indexer list", async () => {
        await invalidation.prowlarrIndexersChanged();
        assert.deepEqual(stale(), sorted(["prowlarrIndexers", "prowlarrCandidates", "t1Indexers", "t10Indexers"]));
    });

    it("trackerImported refreshes the trackers list and every indexer list", async () => {
        await invalidation.trackerImported();
        assert.deepEqual(stale(), sorted(["trackersList", "withStats", "prowlarrIndexers", "prowlarrCandidates", "t1Indexers", "t10Indexers"]));
    });

    it("prowlarrSettingsChanged refreshes everything read through Prowlarr", async () => {
        await invalidation.prowlarrSettingsChanged();
        assert.deepEqual(stale(), sorted(["prowlarrStatus", "prowlarrIndexers", "prowlarrCandidates", "t1Indexers", "t10Indexers"]));
    });

    it("quiSettingsChanged refreshes everything read through qui", async () => {
        await invalidation.quiSettingsChanged();
        assert.deepEqual(stale(), sorted(["quiStatus", "t1Qui"]));
    });

    it("trackerQuiChanged refreshes that tracker's qui settings only", async () => {
        await invalidation.trackerQuiChanged(1);
        assert.deepEqual(stale(), ["t1Qui"]);
    });

    it("apiKeysChanged refreshes the key list but not the scope list", async () => {
        await invalidation.apiKeysChanged();
        assert.deepEqual(stale(), ["apiKeys"]);
    });
});

describe("queryClient defaults", () => {
    it("keeps unused data for a day rather than minutes", () => {
        const { gcTime } = queryClient.getDefaultOptions().queries ?? {};
        assert.ok(typeof gcTime === "number" && gcTime >= 86_400_000);
    });
});
