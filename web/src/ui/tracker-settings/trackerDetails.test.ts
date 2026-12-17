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
import { localTimeZone, zonedWallTimeToInstant } from "../../utils/timezone.ts";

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
        const trackers = [{ slug: "redacted" }, { slug: "anthelion" }];
        assert.deepEqual(usedDefinitionSlugs(definitions, trackers), ["redacted", "anthelion"]);
    });

    it("matches slugs exactly, like the backend", () => {
        assert.deepEqual(usedDefinitionSlugs(definitions, [{ slug: "Redacted" }]), []);
    });

    it("keeps the excepted tracker's own definition available", () => {
        const trackers = [{ slug: "redacted" }, { slug: "orpheus" }];
        assert.deepEqual(usedDefinitionSlugs(definitions, trackers, "redacted"), ["orpheus"]);
    });

    it("ignores trackers whose definition no longer exists", () => {
        assert.deepEqual(usedDefinitionSlugs(definitions, [{ slug: "deleted" }]), []);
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

    it("fills in the join date automatically when the API reads it", () => {
        const def: Definition = {
            slug: "redacted",
            name: "Redacted",
            steps: [{ name: "stats", request: { path: "/ajax.php" }, response: { join_date: { path: "response.stats.joinedDate" } } }],
        };
        assert.equal(detailsForDefinition(def).autoJoinDate, true);
    });

    it("leaves the join date to the user when the API doesn't read it", () => {
        const withApi: Definition = { slug: "aither", name: "Aither", steps: [{ name: "stats", request: { path: "/api/user" }, response: {} }] };
        const withoutApi: Definition = { slug: "hd-torrents", name: "HD-Torrents" };
        assert.equal(detailsForDefinition(withApi).autoJoinDate, false);
        assert.equal(detailsForDefinition(withoutApi).autoJoinDate, false);
    });

    it("reads an existing tracker's slug as its definition", () => {
        const tracker = { name: "HDT", url: "https://hd-torrents.org", slug: "hd-torrents", join_date: null, is_active: true, last_sync: new Date() } as Tracker;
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

    it("loads the join date as the local wall-clock time, seconds included", () => {
        const joined = new Date("2026-05-01T16:50:54Z");
        const tracker = { name: "RED", url: "https://redacted.sh", slug: "redacted", join_date: joined, is_active: true, last_sync: new Date() } as Tracker;
        const wall = detailsFromTracker(tracker).joinDate;
        assert.match(wall, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:54$/);
        assert.equal(zonedWallTimeToInstant(wall, localTimeZone())?.toISOString(), joined.toISOString());
    });

    it("sends back the same instant it loaded when the join date is saved unchanged", () => {
        const joined = new Date("2026-05-01T16:50:54Z");
        const tracker = { name: "RED", url: "https://redacted.sh", slug: "redacted", join_date: joined, is_active: true, last_sync: new Date() } as Tracker;
        const input = toUpdateInput(detailsFromTracker(tracker), true);
        assert.equal(input.join_date, joined.toISOString());
    });

    it("keeps an untouched join date by not sending it on update", () => {
        const tracker = { name: "RED", url: "https://redacted.sh", slug: "redacted", join_date: new Date("2026-05-01T16:50:54Z"), is_active: true, last_sync: new Date() } as Tracker;
        const loaded = detailsFromTracker(tracker);
        const input = toUpdateInput({ ...loaded, name: "Redacted" }, true, loaded);
        assert.equal(input.join_date, undefined);
    });

    it("sends a join date the user changed, read in their time zone", () => {
        const tracker = { name: "RED", url: "https://redacted.sh", slug: "redacted", join_date: new Date("2026-05-01T16:50:54Z"), is_active: true, last_sync: new Date() } as Tracker;
        const loaded = detailsFromTracker(tracker);
        const input = toUpdateInput({ ...loaded, joinDate: "2026-05-02T10:20:30" }, true, loaded);
        assert.equal(input.join_date, zonedWallTimeToInstant("2026-05-02T10:20:30", localTimeZone())?.toISOString());
    });

    it("sends the join date on update when there is nothing to compare against", () => {
        const input = toUpdateInput({ ...details, autoJoinDate: false, joinDate: "2026-05-01T16:50" }, false);
        assert.equal(input.join_date, zonedWallTimeToInstant("2026-05-01T16:50", localTimeZone())?.toISOString());
    });

    it("creates the tracker with the join date read in the user's time zone", () => {
        const input = toCreateInput({ ...details, autoJoinDate: false, joinDate: "2026-05-01T16:50:54" }, false);
        assert.equal(input.join_date?.toISOString(), zonedWallTimeToInstant("2026-05-01T16:50:54", localTimeZone())?.toISOString());
    });

    it("rejects a join date that isn't a valid time", () => {
        assert.equal(validateDetails({ ...details, autoJoinDate: false, joinDate: "2026-05-01" }), "That join date doesn't exist in your time zone.");
        assert.equal(validateDetails({ ...details, autoJoinDate: false, joinDate: "2026-05-01T16:50:54" }), null);
    });

    it("ignores the typed join date while it's filled in automatically", () => {
        assert.equal(validateDetails({ ...details, autoJoinDate: true, joinDate: "nonsense" }), null);
    });
});
