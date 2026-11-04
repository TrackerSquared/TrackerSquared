import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    detailsForDefinition,
    detailsFromTracker,
    toCreateInput,
    toUpdateInput,
    usedDefinitionSlugs,
    validateDetails,
    type TrackerDetailsValue,
} from "./trackerDetails.ts";
import type { Definition, Tracker } from "../../types/tracker.ts";

const details: TrackerDetailsValue = {
    definitionSlug: "hd-torrents",
    name: " HD-Torrents ",
    url: " https://hd-torrents.org ",
    joinDate: "",
    autoJoinDate: true,
    isActive: true,
};

describe("usedDefinitionSlugs", () => {
    const definitions = [{ slug: "redacted" }, { slug: "orpheus" }, { slug: "anthelion" }];

    it("lists definitions that already have a tracker", () => {
        const trackers = [{ id: 1, slug: "redacted" }, { id: 2, slug: "anthelion" }];
        assert.deepEqual(usedDefinitionSlugs(definitions, trackers), ["redacted", "anthelion"]);
    });

    it("matches slugs ignoring case, like the backend's lookups", () => {
        assert.deepEqual(usedDefinitionSlugs(definitions, [{ id: 1, slug: "Redacted" }]), ["redacted"]);
    });

    it("keeps the excepted tracker's own definition available", () => {
        const trackers = [{ id: 1, slug: "redacted" }, { id: 2, slug: "orpheus" }];
        assert.deepEqual(usedDefinitionSlugs(definitions, trackers, 1), ["orpheus"]);
    });

    it("ignores trackers whose definition no longer exists", () => {
        assert.deepEqual(usedDefinitionSlugs(definitions, [{ id: 1, slug: "deleted" }]), []);
    });
});

describe("tracker details", () => {
    it("starts from a definition's slug, name and first URL", () => {
        const def: Definition = { slug: "hd-torrents", name: "HD-Torrents", default_urls: ["https://hd-torrents.org", "https://hdts.ru"] };
        const value = detailsForDefinition(def);
        assert.equal(value.definitionSlug, "hd-torrents");
        assert.equal(value.name, "HD-Torrents");
        assert.equal(value.url, "https://hd-torrents.org");
    });

    it("reads an existing tracker's slug as its definition", () => {
        const tracker = { id: 1, name: "HDT", url: "https://hd-torrents.org", slug: "hd-torrents", join_date: null, is_active: true, last_sync: new Date() } as Tracker;
        assert.equal(detailsFromTracker(tracker).definitionSlug, "hd-torrents");
    });

    it("requires a definition", () => {
        assert.equal(validateDetails({ ...details, definitionSlug: "" }), "Choose a tracker.");
        assert.equal(validateDetails(details), null);
    });

    it("creates the tracker under its definition's slug", () => {
        const input = toCreateInput(details, false);
        assert.equal(input.slug, "hd-torrents");
        assert.equal(input.name, "HD-Torrents");
        assert.equal(input.url, "https://hd-torrents.org");
        assert.equal(input.is_active, false);
    });

    it("never sends the slug on update, since it can't change", () => {
        const input = toUpdateInput({ ...details, definitionSlug: "other" }, true);
        assert.ok(!("slug" in input), `update input has a slug: ${JSON.stringify(input)}`);
        assert.equal(input.is_active, true);
    });
});
