import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ApiKey } from "../types/apiKeys.ts";
import {
    classifyApiKeys,
    groupApiKeys,
    groupScopes,
    keyFlagLabel,
    keyIdleDays,
    matchingPreset,
    revokedInstalls,
    NEVER_USED_AFTER_DAYS,
    REPLACED_AFTER_DAYS,
    SCOPE_PRESETS,
    STALE_AFTER_DAYS,
} from "./apiKeys.ts";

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

describe("classifyApiKeys", () => {
    const now = Date.parse("2026-03-01T00:00:00Z");
    const DAY = 86_400_000;
    const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
    const ago = (ms: number) => new Date(now - ms).toISOString();
    const userscript = (extra: Partial<ApiKey>) => key(1, ago(365 * DAY), { tracker_slug: "lst", ...extra });
    const status = (k: ApiKey, ua = UA) => classifyApiKeys([k], {}, ua, now).get(k.id);
    const flag = (k: ApiKey) => status(k)?.flag;

    it("never flags a hand-made key, however old or unused", () => {
        assert.equal(flag(key(1, ago(365 * DAY))), null);
        assert.equal(flag(key(1, ago(365 * DAY), { last_used: ago(365 * DAY) })), null);
    });

    it("flags a key still unused after a day", () => {
        assert.equal(flag(userscript({ created_at: ago(NEVER_USED_AFTER_DAYS * DAY) })), null);
        assert.equal(flag(userscript({ created_at: ago(NEVER_USED_AFTER_DAYS * DAY + 1) })), "never_used");
    });

    it("calls a never-used key never used, not stale, however old", () => {
        assert.equal(flag(userscript({ created_at: ago(45 * DAY) })), "never_used");
    });

    it("leaves a recently used key alone", () => {
        assert.equal(flag(userscript({ last_used: ago(2 * DAY) })), null);
    });

    it("flags a used key as stale only after more than 30 days", () => {
        assert.equal(flag(userscript({ last_used: ago(STALE_AFTER_DAYS * DAY) })), null);
        assert.equal(flag(userscript({ last_used: ago(STALE_AFTER_DAYS * DAY + 1) })), "stale");
    });

    describe("probably replaced", () => {
        // An older Firefox on the same Linux machine: a different raw User-Agent, the same device label.
        const OLD_UA = "Mozilla/5.0 (X11; Linux x86_64; rv:139.0) Gecko/20100101 Firefox/139.0";
        const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
        const old = (extra: Partial<ApiKey> = {}) => key(1, ago(60 * DAY), { tracker_slug: "lst", device: OLD_UA, last_used: ago(8 * DAY), ...extra });
        const newer = (extra: Partial<ApiKey> = {}) => key(2, ago(10 * DAY), { tracker_slug: "lst", device: UA, last_used: ago(DAY / 24), ...extra });
        const flagsOf = (...keys: ApiKey[]) => {
            const statuses = classifyApiKeys(keys, {}, UA, now);
            return keys.map((k) => statuses.get(k.id)?.flag);
        };

        it("flags an idle key once a newer install on the same kind of device is used since", () => {
            assert.deepEqual(flagsOf(old(), newer()), ["probably_replaced", null]);
        });

        it("waits more than a week, so a device used now and then isn't flagged", () => {
            assert.deepEqual(flagsOf(old({ last_used: ago(6 * DAY) }), newer()), [null, null]);
            assert.deepEqual(flagsOf(old({ last_used: ago(REPLACED_AFTER_DAYS * DAY) }), newer()), [null, null]);
            assert.deepEqual(flagsOf(old({ last_used: ago(REPLACED_AFTER_DAYS * DAY + 1) }), newer()), ["probably_replaced", null]);
        });

        it("isn't replaced by an older install", () => {
            const older = key(2, ago(90 * DAY), { tracker_slug: "lst", device: UA, last_used: ago(DAY / 24) });
            assert.deepEqual(flagsOf(old(), older), [null, null]);
        });

        it("isn't replaced by a newer install that hasn't been used since", () => {
            assert.deepEqual(flagsOf(old({ last_used: ago(10 * DAY) }), newer({ last_used: ago(20 * DAY) })), [null, null]);
            assert.deepEqual(flagsOf(old(), newer({ created_at: ago(DAY / 2), last_used: null })), [null, null]);
        });

        it("isn't replaced by an install on a different kind of device", () => {
            assert.deepEqual(flagsOf(old(), newer({ device: MAC_UA })), [null, null]);
        });

        it("isn't replaced by an install for a different tracker", () => {
            assert.deepEqual(flagsOf(old(), newer({ tracker_slug: "blu" })), [null, null]);
        });

        it("takes priority over never used and stale", () => {
            assert.deepEqual(flagsOf(old({ created_at: ago(20 * DAY), last_used: null }), newer()), ["probably_replaced", null]);
            assert.deepEqual(flagsOf(old({ last_used: ago(45 * DAY) }), newer()), ["probably_replaced", null]);
        });

        it("labels the flag", () => {
            assert.equal(keyFlagLabel("probably_replaced", old(), now), "Probably replaced");
        });
    });

    describe("replaced", () => {
        const OLD_UA = "Mozilla/5.0 (X11; Linux x86_64; rv:139.0) Gecko/20100101 Firefox/139.0";
        const installedPrefixes = { lst: "t2_new0000" };
        const old = (extra: Partial<ApiKey> = {}) =>
            key(1, ago(60 * DAY), { tracker_slug: "lst", prefix: "t2_old0000", device: UA, last_used: ago(9 * DAY), ...extra });
        const installed = (extra: Partial<ApiKey> = {}) =>
            key(2, ago(8 * DAY), { tracker_slug: "lst", prefix: "t2_new0000", device: UA, last_used: ago(DAY / 24), ...extra });
        const statusesOf = (prefixes: Record<string, string>, ...keys: ApiKey[]) => {
            const statuses = classifyApiKeys(keys, prefixes, UA, now);
            return keys.map((k) => statuses.get(k.id));
        };
        const flagsOf = (prefixes: Record<string, string>, ...keys: ApiKey[]) => statusesOf(prefixes, ...keys).map((s) => s?.flag);

        it("flags this browser's key left idle since the installed script's key was made", () => {
            assert.deepEqual(flagsOf(installedPrefixes, old(), installed()), ["replaced", null]);
        });

        it("waits more than a week, so a second device with the same browser isn't flagged", () => {
            assert.deepEqual(flagsOf(installedPrefixes, old({ last_used: ago(3 * DAY) }), installed({ created_at: ago(2 * DAY) })), [null, null]);
        });

        it("isn't replaced when it was used after the installed key was made", () => {
            assert.deepEqual(flagsOf(installedPrefixes, old({ last_used: ago(8 * DAY) }), installed({ created_at: ago(10 * DAY) })), [
                "probably_replaced",
                null,
            ]);
        });

        it("only says replaced for a key made by this exact browser", () => {
            assert.deepEqual(flagsOf(installedPrefixes, old({ device: OLD_UA }), installed()), ["probably_replaced", null]);
        });

        it("only says replaced when the installed script reported its key", () => {
            assert.deepEqual(flagsOf({}, old(), installed()), ["probably_replaced", null]);
            assert.deepEqual(flagsOf({ lst: "t2_gone000" }, old(), installed()), ["probably_replaced", null]);
            assert.deepEqual(flagsOf({ blu: "t2_new0000" }, old(), installed()), ["probably_replaced", null]);
        });

        it("takes priority over never used", () => {
            assert.deepEqual(flagsOf(installedPrefixes, old({ created_at: ago(20 * DAY), last_used: null }), installed()), ["replaced", null]);
        });

        it("marks only the installed script's key as this browser's", () => {
            assert.deepEqual(
                statusesOf(installedPrefixes, old(), installed()).map((s) => s?.thisBrowser),
                [false, true],
            );
        });

        it("falls back to the User-Agent for a script that doesn't report its key", () => {
            assert.deepEqual(
                statusesOf({}, old(), installed()).map((s) => s?.thisBrowser),
                [true, true],
            );
        });

        it("labels the flag", () => {
            assert.equal(keyFlagLabel("replaced", old(), now), "Replaced");
        });
    });

    it("has a status for every key", () => {
        const keys = [key(1, ago(DAY)), userscript({ id: 2 }), userscript({ id: 3 })];
        assert.deepEqual([...classifyApiKeys(keys, {}, UA, now).keys()], [1, 2, 3]);
    });

    it("marks userscript keys made by this browser", () => {
        assert.equal(status(userscript({ device: UA }))?.thisBrowser, true);
        assert.equal(status(userscript({ device: "Other/1.0" }))?.thisBrowser, false);
        assert.equal(status(userscript({}))?.thisBrowser, false);
    });

    it("never marks a hand-made key as this browser's", () => {
        assert.equal(status(key(1, ago(DAY), { device: UA }))?.thisBrowser, false);
    });

    it("labels each flag with its day count", () => {
        assert.equal(keyFlagLabel("never_used", userscript({ created_at: ago(3 * DAY) }), now), "Never used in 3 days");
        assert.equal(keyFlagLabel("stale", userscript({ last_used: ago(DAY + 5000) }), now), "Not used in 1 day");
    });

    it("counts whole idle days", () => {
        assert.equal(keyIdleDays(userscript({ last_used: ago(45 * DAY + 5000) }), now), 45);
        assert.equal(keyIdleDays(key(1, ago(DAY - 1)), now), 0);
    });

    it("reads the server's timestamps, fractional seconds and all", () => {
        assert.equal(keyIdleDays(key(1, "2026-01-15T09:38:21.90555072Z"), now), 44);
    });
});

describe("revokedInstalls", () => {
    const at = "2026-01-01T00:00:00Z";
    const lst = key(1, at, { tracker_slug: "lst", prefix: "t2_aaaaaaa" });
    const blu = key(2, at, { tracker_slug: "blu", prefix: "t2_bbbbbbb" });

    it("flags a script whose key isn't on the server", () => {
        assert.deepEqual(revokedInstalls([lst, blu], { lst: "t2_gone000" }), ["lst"]);
    });

    it("doesn't flag a script whose key is on the server", () => {
        assert.deepEqual(revokedInstalls([lst, blu], { lst: "t2_aaaaaaa", blu: "t2_bbbbbbb" }), []);
    });

    it("only matches a key for the script's own tracker", () => {
        assert.deepEqual(revokedInstalls([lst, blu], { lst: "t2_bbbbbbb" }), ["lst"]);
    });

    it("doesn't match a hand-made key with the same prefix", () => {
        assert.deepEqual(revokedInstalls([key(3, at, { prefix: "t2_aaaaaaa" })], { lst: "t2_aaaaaaa" }), ["lst"]);
    });

    it("never flags a script that didn't report a prefix", () => {
        assert.deepEqual(revokedInstalls([lst], {}), []);
    });

    it("flags every reported script when there are no keys", () => {
        assert.deepEqual(revokedInstalls([], { lst: "t2_aaaaaaa", blu: "t2_bbbbbbb" }), ["blu", "lst"]);
    });
});
