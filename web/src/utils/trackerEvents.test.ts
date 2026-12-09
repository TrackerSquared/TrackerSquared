import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { TrackerEvent } from "../types/trackerEvents.ts";
import { findOverlapping, groupTrackerEvents, mergedRange, timesProblem } from "./trackerEvents.ts";

const at = (s: string) => new Date(`2026-12-${s}:00Z`);

function event(id: number, overrides: Partial<TrackerEvent> = {}): TrackerEvent {
    return {
        id,
        tracker_slug: "tracker",
        kind: "freeleech",
        state: "active",
        starts_at: at("10T00:00"),
        ends_at: at("12T00:00"),
        created_at: at("01T00:00"),
        updated_at: at("01T00:00"),
        ...overrides,
    };
}

describe("findOverlapping", () => {
    const events = [
        event(1),
        event(2, { state: "scheduled", starts_at: at("20T00:00"), ends_at: at("22T00:00") }),
        event(3, { state: "ended", starts_at: at("01T00:00"), ends_at: at("03T00:00") }),
        event(4, { kind: "personal_freeleech", starts_at: at("14T00:00"), ends_at: at("16T00:00") }),
    ];

    it("finds an unended event of the same kind whose times overlap", () => {
        assert.equal(findOverlapping(events, "freeleech", at("11T00:00"), at("13T00:00"))?.id, 1);
        assert.equal(findOverlapping(events, "freeleech", at("21T00:00"), at("25T00:00"))?.id, 2);
    });

    it("counts touching ends as overlapping, as the server does", () => {
        assert.equal(findOverlapping(events, "freeleech", at("12T00:00"), at("13T00:00"))?.id, 1);
        assert.equal(findOverlapping(events, "freeleech", at("18T00:00"), at("20T00:00"))?.id, 2);
    });

    it("ignores ended events, other kinds and the event being edited", () => {
        assert.equal(findOverlapping(events, "freeleech", at("02T00:00"), at("04T00:00")), undefined);
        assert.equal(findOverlapping(events, "freeleech", at("14T12:00"), at("15T00:00")), undefined);
        assert.equal(findOverlapping(events, "freeleech", at("11T00:00"), at("13T00:00"), 1), undefined);
    });

    it("gives the earliest when several overlap", () => {
        assert.equal(findOverlapping(events, "freeleech", at("05T00:00"), at("25T00:00"))?.id, 1);
    });
});

describe("mergedRange", () => {
    it("covers both ranges", () => {
        const r = mergedRange({ start: at("10T00:00"), end: at("12T00:00") }, { start: at("11T00:00"), end: at("15T00:00") });
        assert.deepEqual(r, { start: at("10T00:00"), end: at("15T00:00") });
    });
});

describe("timesProblem", () => {
    const now = at("11T00:00");

    it("refuses an end that isn't after the start", () => {
        assert.ok(timesProblem(at("12T00:00"), at("12T00:00"), now));
        assert.ok(timesProblem(at("12T00:00"), at("11T00:00"), now));
    });

    it("allows any order of past and future for a new event", () => {
        assert.equal(timesProblem(at("01T00:00"), at("02T00:00"), now), null);
        assert.equal(timesProblem(at("20T00:00"), at("22T00:00"), now), null);
    });

    it("refuses moving a running event's start into the future", () => {
        assert.ok(timesProblem(at("11T12:00"), at("14T00:00"), now, event(1)));
        assert.equal(timesProblem(at("09T00:00"), at("14T00:00"), now, event(1)), null);
    });

    it("refuses reopening an ended event", () => {
        const ended = event(3, { state: "ended", starts_at: at("01T00:00"), ends_at: at("03T00:00") });
        assert.ok(timesProblem(at("01T00:00"), at("12T00:00"), now, ended));
        assert.equal(timesProblem(at("01T00:00"), at("04T00:00"), now, ended), null);
    });

    it("lets a scheduled event move anywhere", () => {
        const scheduled = event(2, { state: "scheduled", starts_at: at("20T00:00"), ends_at: at("22T00:00") });
        assert.equal(timesProblem(at("01T00:00"), at("02T00:00"), now, scheduled), null);
    });
});

describe("groupTrackerEvents", () => {
    it("groups by stored state and orders each group", () => {
        const g = groupTrackerEvents([
            event(1, { ends_at: at("15T00:00") }),
            event(2, { ends_at: at("13T00:00") }),
            event(3, { state: "scheduled", starts_at: at("25T00:00"), ends_at: at("26T00:00") }),
            event(4, { state: "scheduled", starts_at: at("20T00:00"), ends_at: at("21T00:00") }),
            event(5, { state: "ended", ends_at: at("02T00:00") }),
            event(6, { state: "ended", ends_at: at("05T00:00") }),
        ]);
        assert.deepEqual(g.active.map((e) => e.id), [2, 1]);
        assert.deepEqual(g.scheduled.map((e) => e.id), [4, 3]);
        assert.deepEqual(g.ended.map((e) => e.id), [6, 5]);
    });
});
