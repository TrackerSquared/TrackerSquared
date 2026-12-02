import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deserializeCache, serializeCache, shouldPersist } from "./cacheStorage.ts";
import { queryKeys as k } from "../api/queryKeys.ts";

describe("shouldPersist", () => {
    it("saves the small data pages open with", () => {
        for (const key of [
            k.trackers.list(),
            k.trackers.withStats({ range: "1w" }),
            k.tracker.stats(1, "1w"),
            k.tracker.sources(1),
            k.tracker.progression(1),
            k.tracker.groupEvents(1),
            k.tracker.targets(1),
            k.automations.list(),
            k.definitions.list(),
            k.targets.list(),
            k.groupEvents.list(),
            k.settings.general(),
            k.userscripts.list(),
            k.system.version(),
            k.system.changelog(),
            k.analytics.sources({ range: "1w" }),
            k.pathways.status(),
        ]) {
            assert.equal(shouldPersist(key), true, JSON.stringify(key));
        }
    });

    it("never saves anything that could hold a secret", () => {
        assert.equal(shouldPersist(k.tracker.credentials(1)), false);
        assert.equal(shouldPersist(k.webhooks.list()), false);
    });

    // Signing out wipes the saved cache, but the user's own details shouldn't
    // be written there in the first place.
    it("never saves who is signed in", () => {
        assert.equal(shouldPersist(k.auth.me()), false);
        assert.equal(shouldPersist(k.auth.status()), false);
    });

    it("never saves API key details", () => {
        assert.equal(shouldPersist(k.auth.keys()), false);
        assert.equal(shouldPersist(k.auth.keyScopes()), false);
    });

    it("leaves out large lists", () => {
        assert.equal(shouldPersist(k.tracker.data(1, "1M")), false);
        assert.equal(shouldPersist(k.datapoints.list({ limit: 50 })), false);
        assert.equal(shouldPersist(k.datapoints.fleet("1w")), false);
        assert.equal(shouldPersist(k.analytics.trends({ range: "1w" }, "1d")), false);
        assert.equal(shouldPersist(k.pathways.trackers()), false);
    });

    it("leaves out live state from other services", () => {
        assert.equal(shouldPersist(k.prowlarr.status()), false);
        assert.equal(shouldPersist(k.qui.status()), false);
        assert.equal(shouldPersist(k.tracker.prowlarrIndexers(1)), false);
        assert.equal(shouldPersist(k.tracker.qui(1)), false);
        assert.equal(shouldPersist(k.jobs.list()), false);
    });
});

describe("cache serialization", () => {
    it("brings dates back as dates, wherever they are", () => {
        const when = new Date("2026-03-01T10:00:00.000Z");
        const restored = deserializeCache<{ a: Date; list: { at: Date }[] }>(
            serializeCache({ a: when, list: [{ at: when }] }),
        );
        assert.ok(restored.a instanceof Date);
        assert.equal(restored.a.getTime(), when.getTime());
        assert.ok(restored.list[0].at instanceof Date);
    });

    it("keeps an invalid date invalid instead of failing the save", () => {
        const restored = deserializeCache<{ d: Date }>(serializeCache({ d: new Date(NaN) }));
        assert.ok(restored.d instanceof Date);
        assert.ok(Number.isNaN(restored.d.getTime()));
    });

    it("leaves other values as JSON has them", () => {
        const value = { n: 1, s: "2026-03-01T10:00:00.000Z", nil: null, nested: { ok: true } };
        assert.deepEqual(deserializeCache(serializeCache(value)), value);
    });

    it("does not mistake ordinary objects for dates", () => {
        const value = { __date: "x", other: 1 };
        assert.deepEqual(deserializeCache(serializeCache(value)), value);
    });
});
