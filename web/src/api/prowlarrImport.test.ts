import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { importErrorMessage } from "./prowlarrImport.ts";

function httpError(status: number, data: unknown): AxiosError {
    const response = { status, data, statusText: "", headers: {}, config: { headers: new AxiosHeaders() } } as AxiosResponse;
    return new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", undefined, undefined, response);
}

describe("importErrorMessage", () => {
    it("says Prowlarr refused the key on a 403, not that the session ended", () => {
        assert.match(importErrorMessage(httpError(403, "prowlarr rejected the api key")), /Prowlarr rejected/);
    });

    it("says Prowlarr couldn't be reached on a 502", () => {
        assert.match(importErrorMessage(httpError(502, "could not reach prowlarr")), /Couldn't reach Prowlarr/);
    });

    it("points to the integration settings when Prowlarr isn't configured", () => {
        assert.match(importErrorMessage(httpError(400, "prowlarr not configured\n")), /Settings → Integrations/);
    });

    it("shows the server's message for other bad requests", () => {
        assert.equal(importErrorMessage(httpError(400, "indexer slugs do not match")), "indexer slugs do not match");
    });

    it("shows the server's message for a conflict", () => {
        assert.equal(importErrorMessage(httpError(409, { error: "tracker already exists" })), "tracker already exists");
    });

    it("shows the server's message for a missing indexer", () => {
        assert.equal(importErrorMessage(httpError(404, "ID not found")), "ID not found");
    });

    it("falls back to a general message when there's nothing to show", () => {
        assert.equal(importErrorMessage(httpError(500, "")), "Couldn't import from Prowlarr.");
    });

    it("uses a plain error's message", () => {
        assert.equal(importErrorMessage(new Error("network down")), "network down");
    });
});
