import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeQuiGroup, quiErrorText, sortQuiGroups } from "./qui.ts";

describe("qui group helpers", () => {
    it("sorts groups with torrents first, then empty ones, each by name", () => {
        const sorted = sortQuiGroups([
            { group: "Seedpool", torrents: 0, size: 0 },
            { group: "Blutopia", torrents: 3, size: 10 },
            { group: "Anthelion", torrents: 0, size: 0 },
            { group: "Aither", torrents: 548, size: 99 },
        ]);
        assert.deepEqual(sorted.map((g) => g.group), ["Aither", "Blutopia", "Anthelion", "Seedpool"]);
    });

    it("doesn't reorder the list it was given", () => {
        const groups = [{ group: "B", torrents: 0, size: 0 }, { group: "A", torrents: 1, size: 1 }];
        sortQuiGroups(groups);
        assert.equal(groups[0].group, "B");
    });

    it("describes a group by torrent count and size", () => {
        assert.match(describeQuiGroup({ group: "A", torrents: 1, size: 0 }), /^1 torrent · 0 B$/);
        assert.match(describeQuiGroup({ group: "A", torrents: 2, size: 0 }), /^2 torrents · /);
    });
});

describe("quiErrorText", () => {
    it("shows the server's reason for a 400", () => {
        assert.equal(quiErrorText(400, "qui requires >=v1.36.0\n"), "qui requires >=v1.36.0");
        assert.equal(quiErrorText(400, ""), "qui rejected the request.");
    });

    it("explains a rejected key and an unreachable qui", () => {
        assert.match(quiErrorText(403, "bad credentials"), /API key/);
        assert.match(quiErrorText(502, "Upstream tracker unreachable"), /Couldn't reach qui/);
    });

    it("doesn't pass a server error's text through", () => {
        assert.equal(quiErrorText(500, "failed to get tracker configurations"), "Something went wrong talking to qui.");
        assert.equal(quiErrorText(undefined, "Network Error"), "Something went wrong talking to qui.");
    });
});
