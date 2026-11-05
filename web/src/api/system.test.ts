import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import apiClient from "./client.ts";
import { getVersion } from "./system.ts";

describe("system API client", () => {
    const originalGet = apiClient.get;

    afterEach(() => {
        apiClient.get = originalGet;
    });

    it("fetches version from /version", async () => {
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string) => {
            assert.equal(url, "/version");
            return { data: { version: "v1.2.3", commit: "abc1234" } };
        };

        assert.deepEqual(await getVersion(), { version: "v1.2.3", commit: "abc1234" });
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
});
