import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import apiClient from "./client.ts";
import { checkVersion, getChangelog, getInfo, getVersion } from "./system.ts";

describe("system API client", () => {
    const originalGet = apiClient.get;
    const originalPost = apiClient.post;

    afterEach(() => {
        apiClient.get = originalGet;
        apiClient.post = originalPost;
    });

    it("fetches version from /system/version", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string) => {
            assert.equal(url, "/system/version");
            return { data: { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true } };
        };

        assert.deepEqual(await getVersion(), { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true });
    });

    it("fetches server settings from /system/info", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string) => {
            assert.equal(url, "/system/info");
            return { data: { host_rate_limit_ms: 5000, minimum_sync_frequency_seconds: 3600 } };
        };

        assert.deepEqual(await getInfo(), { host_rate_limit_ms: 5000, minimum_sync_frequency_seconds: 3600 });
    });

    // Caching belongs to useQuery, so every call asks the server.
    it("does not cache between calls", async () => {
        let callCount = 0;
        // @ts-expect-error mocking for test
        apiClient.get = async () => {
            callCount++;
            return { data: { version: "dev", commit: "none" } };
        };

        await getVersion();
        await getVersion();
        assert.equal(callCount, 2);
    });

    it("passes on a failed request", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async () => {
            throw new Error("network down");
        };

        await assert.rejects(getVersion(), /network down/);
    });

    it("fetches the changelog as text and parses it", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string, config?: { responseType?: string }) => {
            assert.equal(url, "/system/changelog");
            assert.equal(config?.responseType, "text");
            return { data: "# Changelog\n\n## [1.0.0] - 2026-01-01\n\n### Added\n\n- A thing\n" };
        };

        assert.deepEqual(await getChangelog(), [
            {
                version: "1.0.0",
                date: "2026-01-01",
                notes: [],
                sections: [{ heading: "Added", items: [{ text: "A thing", children: [] }] }],
            },
        ]);
    });

    it("passes on a failed changelog request", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async () => {
            throw new Error("network down");
        };

        await assert.rejects(getChangelog(), /network down/);
    });

    it("checks for updates with a POST to /system/version and returns the fresh version", async () => {
        let calls = 0;
        // @ts-expect-error mocking for test
        apiClient.post = async (url: string, body?: unknown) => {
            calls++;
            assert.equal(url, "/system/version");
            assert.equal(body, undefined);
            return { data: { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true } };
        };

        assert.deepEqual(await checkVersion(), { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true });
        assert.equal(calls, 1);
    });

    it("passes on a failed check with the server's message", async () => {
        // @ts-expect-error mocking for test
        apiClient.post = async () => {
            throw new Error("could not reach github");
        };

        await assert.rejects(checkVersion(), /could not reach github/);
    });
});
