import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import apiClient, { isUnauthorizedError, retryUnlessNotFound, retryUnlessUnauthorized, setUnauthorizedHandler } from "./client.ts";
import { changePasswordErrorMessage, loginErrorMessage } from "../components/auth/authErrors.ts";

// Answers every request with this status and body, as the server would.
function respondWith(status: number, data: unknown = ""): AxiosAdapter {
    return async (config: InternalAxiosRequestConfig) => {
        const response = { data, status, statusText: "", headers: {}, config };
        if (status >= 200 && status < 300) return response;
        throw new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", config, null, response);
    };
}

function errorWithStatus(status: number): AxiosError {
    const config = { headers: {} } as InternalAxiosRequestConfig;
    return new AxiosError("failed", "ERR_BAD_RESPONSE", config, null, { data: "", status, statusText: "", headers: {}, config });
}

describe("session ending on 401", () => {
    const originalAdapter = apiClient.defaults.adapter;

    afterEach(() => {
        apiClient.defaults.adapter = originalAdapter;
        setUnauthorizedHandler(null);
    });

    async function callsHandler(url: string, status: number, method: "get" | "post" = "get"): Promise<boolean> {
        let called = false;
        setUnauthorizedHandler(() => {
            called = true;
        });
        apiClient.defaults.adapter = respondWith(status, "not logged in");
        await (method === "get" ? apiClient.get(url) : apiClient.post(url, {})).catch(() => {});
        return called;
    }

    it("reports a 401 from any endpoint", async () => {
        assert.equal(await callsHandler("/trackers", 401), true);
        assert.equal(await callsHandler("/auth/logout", 401, "post"), true);
        assert.equal(await callsHandler("/auth/me", 401), true);
    });

    // A 401 from login is a wrong password, not an ended session.
    it("doesn't report a 401 from login", async () => {
        assert.equal(await callsHandler("/auth/login", 401, "post"), false);
    });

    it("doesn't report other errors", async () => {
        for (const status of [400, 403, 404, 429, 500]) {
            assert.equal(await callsHandler("/trackers", status), false, `status ${status}`);
        }
    });

    it("still rejects with the server's message", async () => {
        setUnauthorizedHandler(() => {});
        apiClient.defaults.adapter = respondWith(401, "not logged in\n");
        await assert.rejects(apiClient.get("/trackers"), (err: Error) => err.message === "not logged in");
    });
});

describe("retrying", () => {
    it("recognises a 401", () => {
        assert.equal(isUnauthorizedError(errorWithStatus(401)), true);
        assert.equal(isUnauthorizedError(errorWithStatus(403)), false);
        assert.equal(isUnauthorizedError(new Error("x")), false);
    });

    it("retries once, but never a 401", () => {
        assert.equal(retryUnlessUnauthorized(0, errorWithStatus(500)), true);
        assert.equal(retryUnlessUnauthorized(1, errorWithStatus(500)), false);
        assert.equal(retryUnlessUnauthorized(0, errorWithStatus(401)), false);
    });

    it("doesn't retry a 401 or a 404 for lookups", () => {
        assert.equal(retryUnlessNotFound(0, errorWithStatus(500)), true);
        assert.equal(retryUnlessNotFound(0, errorWithStatus(404)), false);
        assert.equal(retryUnlessNotFound(0, errorWithStatus(401)), false);
    });
});

describe("login error messages", () => {
    it("explains wrong credentials and rate limiting plainly", () => {
        assert.equal(loginErrorMessage(errorWithStatus(401)), "Wrong username or password.");
        assert.match(loginErrorMessage(errorWithStatus(429)), /Too many attempts/);
    });

    it("shows the server's text for anything else", () => {
        const err = errorWithStatus(400);
        err.response!.data = "Invalid request body";
        assert.equal(loginErrorMessage(err), "Invalid request body");
    });
});

describe("change password error messages", () => {
    function badRequest(text: string): AxiosError {
        const err = errorWithStatus(400);
        err.response!.data = `${text}\n`;
        return err;
    }

    it("explains a wrong current password plainly", () => {
        assert.equal(changePasswordErrorMessage(badRequest("password incorrect")), "Your current password is wrong.");
    });

    it("shows the server's reason a new password was refused", () => {
        assert.equal(changePasswordErrorMessage(badRequest("password too short")), "password too short");
    });
});
