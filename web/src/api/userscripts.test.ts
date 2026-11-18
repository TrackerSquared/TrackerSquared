import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getUserscriptDownloadUrl } from "./userscripts.ts";

describe("getUserscriptDownloadUrl", () => {
    it("always carries the key", () => {
        assert.equal(getUserscriptDownloadUrl("demo", "t2_abc"), "/userscripts/demo.user.js?api_key=t2_abc");
    });

    it("adds every setting it's given, including zero", () => {
        const url = new URL(getUserscriptDownloadUrl("demo", "t2_abc", { cooldown: 30, notifs: 0, retries: 3, backoff: 60 }), "http://x");
        assert.equal(url.pathname, "/userscripts/demo.user.js");
        assert.deepEqual(Object.fromEntries(url.searchParams), {
            api_key: "t2_abc",
            cooldown: "30",
            notifs: "0",
            retries: "3",
            backoff: "60",
        });
    });

    it("escapes the slug", () => {
        assert.ok(getUserscriptDownloadUrl("a/b", "k").startsWith("/userscripts/a%2Fb.user.js?"));
    });
});
