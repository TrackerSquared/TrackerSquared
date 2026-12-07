import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { prowlarrTestErrorText } from "./prowlarr.ts";

describe("prowlarrTestErrorText", () => {
    it("shows the server's reason for a bad request", () => {
        assert.equal(prowlarrTestErrorText(400, "no api key given"), "no api key given");
    });

    it("says the key was rejected on a 403", () => {
        assert.match(prowlarrTestErrorText(403, "bad credentials"), /rejected the API key/);
    });

    it("says the URL isn't Prowlarr when something else answered", () => {
        assert.match(prowlarrTestErrorText(502, "url did not respond as prowlarr"), /isn't Prowlarr/);
    });

    it("says Prowlarr couldn't be reached on any other 502", () => {
        assert.match(prowlarrTestErrorText(502, "prowlarr unreachable"), /Couldn't reach Prowlarr/);
    });

    it("falls back to a general message for anything else", () => {
        assert.equal(prowlarrTestErrorText(500, "failed request"), "Something went wrong talking to Prowlarr.");
    });
});
