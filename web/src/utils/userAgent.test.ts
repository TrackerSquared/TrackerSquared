import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeUserAgent } from "./userAgent.ts";

describe("describeUserAgent", () => {
    const cases: [string, string][] = [
        ["Mozilla/5.0 (X11; Linux x86_64; rv:160.0) Gecko/20100101 Firefox/160.0", "Firefox on Linux"],
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Chrome on Windows"],
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0", "Edge on Windows"],
        ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", "Safari on macOS"],
        ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Safari on iOS"],
        ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", "Chrome on Android"],
        ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Chrome on ChromeOS"],
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 OPR/120.0.0.0", "Opera on Windows"],
    ];
    for (const [ua, label] of cases) {
        it(`reads ${label}`, () => assert.equal(describeUserAgent(ua), label));
    }

    it("names just the browser or just the system when only one is known", () => {
        assert.equal(describeUserAgent("Firefox/160.0"), "Firefox");
        assert.equal(describeUserAgent("SomethingNew (Windows NT 10.0)"), "Browser on Windows");
    });

    it("says so when nothing is recognised or there is no UA", () => {
        assert.equal(describeUserAgent("curl/8.10.1"), "Unknown browser");
        assert.equal(describeUserAgent(""), "Unknown device");
        assert.equal(describeUserAgent(undefined), "Unknown device");
    });
});
