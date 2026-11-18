import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ApiKey } from "../types/apiKeys.ts";
import { groupApiKeys, groupScopes, matchingPreset, SCOPE_PRESETS } from "./apiKeys.ts";

function key(id: number, created_at: string, extra: Partial<ApiKey> = {}): ApiKey {
    return { id, name: `key${id}`, prefix: "t2_0000000", scopes: ["data:read"], created_at, last_used: null, used_count: 0, ...extra };
}

describe("groupApiKeys", () => {
    it("puts userscript keys in per-tracker groups and the rest after", () => {
        const { userscripts, other } = groupApiKeys([
            key(1, "2026-01-01T00:00:00Z"),
            key(2, "2026-01-02T00:00:00Z", { tracker_slug: "zeta" }),
            key(3, "2026-01-03T00:00:00Z", { tracker_slug: "alpha" }),
            key(4, "2026-01-04T00:00:00Z", { tracker_slug: "zeta" }),
        ]);
        assert.deepEqual(
            userscripts.map((g) => [g.slug, g.keys.map((k) => k.id)]),
            [["alpha", [3]], ["zeta", [4, 2]]],
        );
        assert.deepEqual(other.map((k) => k.id), [1]);
    });

    it("handles no keys", () => {
        assert.deepEqual(groupApiKeys([]), { userscripts: [], other: [] });
    });
});

describe("groupScopes", () => {
    it("makes one row per area and orders actions read, write, execute", () => {
        const { areas, actions } = groupScopes(["actions:execute", "actions:read", "data:read", "data:write", "ingest:write"]);
        assert.deepEqual(actions, ["read", "write", "execute"]);
        assert.deepEqual(areas, [
            { area: "actions", scopes: { execute: "actions:execute", read: "actions:read" } },
            { area: "data", scopes: { read: "data:read", write: "data:write" } },
            { area: "ingest", scopes: { write: "ingest:write" } },
        ]);
    });

    it("keeps actions it doesn't know, after the known ones", () => {
        assert.deepEqual(groupScopes(["a:read", "a:admin"]).actions, ["read", "admin"]);
    });

    it("keeps a scope with no action rather than dropping it", () => {
        assert.deepEqual(groupScopes(["everything"]), { areas: [{ area: "everything", scopes: { "": "everything" } }], actions: [""] });
    });
});

describe("scope presets", () => {
    const all = ["credentials:read", "credentials:write", "data:read", "data:write", "ingest:write", "trackers:read"];
    const pick = (id: string) => SCOPE_PRESETS.find((p) => p.id === id)!.pick(all);

    it("read-only takes every read scope except credentials", () => {
        assert.deepEqual(pick("read"), ["data:read", "trackers:read"]);
    });

    it("send stats takes only ingest", () => {
        assert.deepEqual(pick("ingest"), ["ingest:write"]);
    });

    it("full access takes everything", () => {
        assert.deepEqual(pick("full"), all);
    });

    it("matches a selection only when it's exactly a preset", () => {
        assert.equal(matchingPreset(new Set(["data:read", "trackers:read"]), all), "read");
        assert.equal(matchingPreset(new Set(["data:read"]), all), null);
        assert.equal(matchingPreset(new Set(all), all), "full");
        assert.equal(matchingPreset(new Set(), all), null);
    });
});
