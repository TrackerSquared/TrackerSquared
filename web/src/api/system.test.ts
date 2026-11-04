import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import apiClient from "./client.ts";
import { getVersion, clearVersionCache } from "./system.ts";

describe("system API client", () => {
    const originalGet = apiClient.get;

    beforeEach(() => {
        clearVersionCache();
    });

    afterEach(() => {
        apiClient.get = originalGet;
        clearVersionCache();
    });

    it("fetches version from /version and caches the result", async () => {
        let callCount = 0;
        // Mock apiClient.get
        // @ts-expect-error mocking for test
        apiClient.get = async (url: string) => {
            callCount++;
            assert.equal(url, "/version");
            return {
                data: {
                    version: "v1.2.3",
                    commit: "abc1234",
                },
            };
        };

        const res1 = await getVersion();
        assert.deepEqual(res1, { version: "v1.2.3", commit: "abc1234" });
        assert.equal(callCount, 1);

        // Calling a second time should return cached result without another HTTP call
        const res2 = await getVersion();
        assert.deepEqual(res2, { version: "v1.2.3", commit: "abc1234" });
        assert.equal(callCount, 1);
    });

    it("clearing cache allows subsequent fetch", async () => {
        let callCount = 0;
        // @ts-expect-error mocking for test
        apiClient.get = async () => {
            callCount++;
            return {
                data: {
                    version: "dev",
                    commit: "none",
                },
            };
        };

        await getVersion();
        assert.equal(callCount, 1);

        clearVersionCache();
        await getVersion();
        assert.equal(callCount, 2);
    });
});
