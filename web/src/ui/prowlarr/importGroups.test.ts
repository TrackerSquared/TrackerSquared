import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ImportCandidate } from "../../types/prowlarr.ts";
import {
    groupCandidates,
    groupPickState,
    importSummary,
    importWizardPath,
    parseIdList,
    pickFromIds,
    selectionFor,
    toggleCandidate,
    toggleGroup,
    type CandidateGroup,
} from "./importGroups.ts";

const NO_CREDS = { has_username: false, has_password: false, has_api_key: false, has_cookies: false };

function candidate(prowlarr_id: number, name: string, slug: string | null, url = `https://${name.toLowerCase()}.example/`): ImportCandidate {
    return { prowlarr_id, name, url, slug, enabled: true, credentials_present: NO_CREDS };
}

const AITHER = candidate(36, "Aither", "aither", "https://aither.cc/");
const AITHER_FL = candidate(37, "Aither - FL", "aither", "https://aither.cc/fl/");
const BLU = candidate(40, "Blutopia", "blu");
const NYAA = candidate(31, "Nyaa.si", null);
const TL = candidate(50, "TorrentLeech", "tl");
const CANDIDATES = [AITHER_FL, NYAA, BLU, AITHER, TL];

const DEFINITIONS = [
    { slug: "aither", name: "Aither" },
    { slug: "blu", name: "Blutopia" },
    { slug: "tl", name: "TorrentLeech" },
];

function group(slug: string | null, groups = groupCandidates(CANDIDATES, DEFINITIONS, [])): CandidateGroup {
    const found = groups.find((g) => g.slug === slug);
    assert.ok(found);
    return found;
}

describe("groupCandidates", () => {
    it("groups indexers that match the same definition into one tracker", () => {
        const aither = group("aither");
        assert.equal(aither.name, "Aither");
        assert.deepEqual(aither.candidates.map((c) => c.prowlarr_id), [37, 36]);
    });

    it("marks trackers that already exist as added", () => {
        const groups = groupCandidates(CANDIDATES, DEFINITIONS, [{ slug: "blu" }]);
        assert.equal(group("blu", groups).state, "added");
        assert.equal(group("aither", groups).state, "importable");
    });

    it("puts indexers with no definition in one unmatched group", () => {
        const unmatched = group(null);
        assert.equal(unmatched.state, "unmatched");
        assert.deepEqual(unmatched.candidates, [NYAA]);
    });

    it("orders importable trackers first, then added, then unmatched, each by name", () => {
        const groups = groupCandidates(CANDIDATES, DEFINITIONS, [{ slug: "aither" }]);
        assert.deepEqual(groups.map((g) => g.slug), ["blu", "tl", "aither", null]);
    });

    it("falls back to the slug when the definition isn't loaded", () => {
        assert.equal(group("aither", groupCandidates(CANDIDATES, [], [])).name, "aither");
    });

    it("keeps a whole group when the tracker's name matches the search", () => {
        const groups = groupCandidates(CANDIDATES, DEFINITIONS, [], "AITHER");
        assert.deepEqual(groups.map((g) => g.slug), ["aither"]);
        assert.equal(groups[0].candidates.length, 2);
    });

    it("keeps only the matching indexers when just they match the search", () => {
        const groups = groupCandidates(CANDIDATES, DEFINITIONS, [], "fl/");
        assert.deepEqual(groups.map((g) => g.candidates.map((c) => c.prowlarr_id)), [[37]]);
    });

    it("searches unmatched indexers by their own name", () => {
        assert.deepEqual(groupCandidates(CANDIDATES, DEFINITIONS, [], "nyaa").map((g) => g.slug), [null]);
        assert.deepEqual(groupCandidates(CANDIDATES, DEFINITIONS, [], "no matching"), []);
    });

    it("returns nothing for no candidates", () => {
        assert.deepEqual(groupCandidates([], DEFINITIONS, []), []);
    });
});

describe("picking", () => {
    it("ticking a group picks all its indexers", () => {
        assert.deepEqual(toggleGroup(null, group("aither")), { slug: "aither", prowlarrIds: [37, 36] });
    });

    it("ticking a group replaces a pick from another tracker", () => {
        const pick = { slug: "blu", prowlarrIds: [40] };
        assert.deepEqual(toggleGroup(pick, group("aither")), { slug: "aither", prowlarrIds: [37, 36] });
    });

    it("ticking a partly picked group picks the rest", () => {
        const pick = { slug: "aither", prowlarrIds: [36] };
        assert.equal(groupPickState(pick, group("aither")), "some");
        assert.deepEqual(toggleGroup(pick, group("aither")), { slug: "aither", prowlarrIds: [37, 36] });
    });

    it("unticking a fully picked group clears the pick", () => {
        const pick = { slug: "aither", prowlarrIds: [36, 37] };
        assert.equal(groupPickState(pick, group("aither")), "all");
        assert.equal(toggleGroup(pick, group("aither")), null);
    });

    it("can untick one indexer of a group", () => {
        const pick = { slug: "aither", prowlarrIds: [37, 36] };
        assert.deepEqual(toggleCandidate(pick, group("aither"), AITHER_FL), { slug: "aither", prowlarrIds: [36] });
    });

    it("ticking an indexer from another tracker starts a new pick with just it", () => {
        const pick = { slug: "aither", prowlarrIds: [37, 36] };
        assert.deepEqual(toggleCandidate(pick, group("blu"), BLU), { slug: "blu", prowlarrIds: [40] });
    });

    it("unticking the last indexer clears the pick", () => {
        assert.equal(toggleCandidate({ slug: "aither", prowlarrIds: [36] }, group("aither"), AITHER), null);
    });

    it("can't pick from a tracker that's already added", () => {
        const added = group("blu", groupCandidates(CANDIDATES, DEFINITIONS, [{ slug: "blu" }]));
        const pick = { slug: "aither", prowlarrIds: [36] };
        assert.equal(toggleGroup(pick, added), pick);
        assert.equal(toggleCandidate(pick, added, BLU), pick);
    });

    it("can't pick an indexer with no definition", () => {
        assert.equal(toggleGroup(null, group(null)), null);
        assert.equal(toggleCandidate(null, group(null), NYAA), null);
    });

    it("an unpicked group is none", () => {
        assert.equal(groupPickState(null, group("aither")), "none");
        assert.equal(groupPickState({ slug: "blu", prowlarrIds: [40] }, group("aither")), "none");
    });
});

describe("selectionFor", () => {
    it("fills in the tracker's name and the first chosen indexer's URL in Prowlarr's order, without a trailing slash", () => {
        assert.deepEqual(selectionFor({ slug: "aither", prowlarrIds: [36, 37] }, CANDIDATES, DEFINITIONS), {
            slug: "aither",
            prowlarrIds: [37, 36],
            name: "Aither",
            url: "https://aither.cc/fl",
            indexerNames: ["Aither - FL", "Aither"],
        });
    });

    it("drops IDs Prowlarr no longer has", () => {
        assert.deepEqual(selectionFor({ slug: "aither", prowlarrIds: [36, 99] }, CANDIDATES, DEFINITIONS)?.prowlarrIds, [36]);
    });

    it("is null when nothing picked is left", () => {
        assert.equal(selectionFor({ slug: "aither", prowlarrIds: [99] }, CANDIDATES, DEFINITIONS), null);
    });
});

describe("pickFromIds", () => {
    it("picks the indexers when they all match one tracker", () => {
        assert.deepEqual(pickFromIds([36, 37], CANDIDATES, []), { slug: "aither", prowlarrIds: [36, 37] });
    });

    it("ignores repeated IDs", () => {
        assert.deepEqual(pickFromIds([36, 36], CANDIDATES, []), { slug: "aither", prowlarrIds: [36] });
    });

    it("is null for indexers of two trackers", () => {
        assert.equal(pickFromIds([36, 40], CANDIDATES, []), null);
    });

    it("is null for an indexer Prowlarr doesn't have", () => {
        assert.equal(pickFromIds([36, 99], CANDIDATES, []), null);
    });

    it("is null for an indexer with no definition", () => {
        assert.equal(pickFromIds([31], CANDIDATES, []), null);
    });

    it("is null for a tracker that's already added", () => {
        assert.equal(pickFromIds([36], CANDIDATES, [{ slug: "aither" }]), null);
    });

    it("is null for no IDs", () => {
        assert.equal(pickFromIds([], CANDIDATES, []), null);
    });
});

describe("importWizardPath", () => {
    it("links to the wizard with the IDs parseIdList reads back", () => {
        const path = importWizardPath([36, 37]);
        assert.equal(path, "/trackers/new?prowlarr=36,37");
        assert.deepEqual(parseIdList(new URL(path, "http://x").searchParams.get("prowlarr") ?? ""), [36, 37]);
    });
});

describe("parseIdList", () => {
    it("reads comma-separated IDs", () => {
        assert.deepEqual(parseIdList("36,37"), [36, 37]);
        assert.deepEqual(parseIdList(" 36 , 37 "), [36, 37]);
    });

    it("is null when any part isn't a whole number", () => {
        assert.equal(parseIdList("36,abc"), null);
        assert.equal(parseIdList("36,"), null);
        assert.equal(parseIdList(""), null);
        assert.equal(parseIdList("-1"), null);
    });
});

describe("importSummary", () => {
    it("counts trackers ready and added, and unsupported indexers", () => {
        const groups = groupCandidates([...CANDIDATES, candidate(32, "Other", null)], DEFINITIONS, [{ slug: "tl" }]);
        assert.deepEqual(importSummary(groups), { ready: 2, added: 1, unsupported: 2 });
    });

    it("is all zero for no candidates", () => {
        assert.deepEqual(importSummary([]), { ready: 0, added: 0, unsupported: 0 });
    });
});
