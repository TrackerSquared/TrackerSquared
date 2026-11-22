import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeQuiGroup, sortQuiGroups } from "./qui.ts";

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
