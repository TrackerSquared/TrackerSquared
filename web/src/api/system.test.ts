import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import apiClient from "./client.ts";
import { getChangelog, getVersion } from "./system.ts";

describe("system API client", () => {
    const originalGet = apiClient.get;

    afterEach(() => {
        apiClient.get = originalGet;
    });

    it("fetches version from /system/version", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string) => {
            assert.equal(url, "/system/version");
            return { data: { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true } };
        };

        assert.deepEqual(await getVersion(), { version: "v1.2.3", commit: "abc1234", latest_version: "v1.3.0", update_available: true });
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
});
