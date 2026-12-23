import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { effectiveUserscriptParams, retiredInstalls, type UserscriptDefaults } from "./userscriptParams.ts";

const defaults: UserscriptDefaults = {
    defaultUserscriptCooldownMinutes: 30,
    defaultUserscriptNotificationCooldownMinutes: 5,
    defaultUserscriptRetryCount: 3,
    defaultUserscriptBackoffMinutes: 60,
};

describe("effectiveUserscriptParams", () => {
    it("uses the defaults when nothing else is set", () => {
        assert.deepEqual(effectiveUserscriptParams(defaults), {
            cooldown: 30,
            notifs: 5,
            retries: 3,
            backoff: 60,
            isCustom: false,
        });
    });

    it("prefers an override over the installed value, and the installed value over the default", () => {
        const result = effectiveUserscriptParams(defaults, { retryCount: 5 }, { retryCount: 1, backoffMinutes: 15 });
        assert.equal(result.retries, 5);
        assert.equal(result.backoff, 15);
        assert.equal(result.cooldown, 30);
        assert.equal(result.isCustom, true);
    });

    it("treats an explicit 0 as a value, not as missing", () => {
        assert.equal(effectiveUserscriptParams(defaults, { retryCount: 0 }).retries, 0);
    });
});

describe("retiredInstalls", () => {
    const available = [{ slug: "lst" }, { slug: "blutopia" }];

    it("lists installed scripts the server no longer has, in order", () => {
        assert.deepEqual(retiredInstalls(available, ["retroflix", "lst", "aither"]), ["aither", "retroflix"]);
    });

    it("is empty when every installed script is still on the server", () => {
        assert.deepEqual(retiredInstalls(available, ["blutopia", "lst"]), []);
    });

    it("ignores the case of slugs", () => {
        assert.deepEqual(retiredInstalls([{ slug: "LST" }], ["lst"]), []);
    });
});
