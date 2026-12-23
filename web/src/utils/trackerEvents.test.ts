import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { TrackerEvent } from "../types/trackerEvents.ts";
import { extendedRange, findOverlapping, freeleechBands, groupTrackerEvents, hasUnknownEnd, mergedRange, runningByTracker, snapTime, timelineTicks, timelineWindow, timesProblem } from "./trackerEvents.ts";

const at = (s: string) => new Date(`2026-12-${s}:00Z`);

function event(id: number, overrides: Partial<TrackerEvent> = {}): TrackerEvent {
    return {
        id,
        tracker_slug: "tracker",
        kind: "freeleech",
        state: "active",
        starts_at: at("10T00:00"),
        ends_at: at("12T00:00"),
        ends_at_estimated: false,
        created_at: at("01T00:00"),
        updated_at: at("01T00:00"),
        ...overrides,
    };
}

describe("hasUnknownEnd", () => {
    it("is true only while an event with an estimated end is running", () => {
        assert.equal(hasUnknownEnd(event(1, { ends_at_estimated: true })), true);
        assert.equal(hasUnknownEnd(event(1)), false);
        // Once it has ended, its end is history.
        assert.equal(hasUnknownEnd(event(1, { ends_at_estimated: true, state: "ended" })), false);
    });
});

describe("extendedRange", () => {
    const typed = { start: at("11T00:00"), end: at("11T12:00") };

    it("covers both when the event's end is known", () => {
        assert.deepEqual(extendedRange(event(1), typed), { start: at("10T00:00"), end: at("12T00:00") });
    });

    it("uses the typed end, even an earlier one, when the event's end is unknown", () => {
        assert.deepEqual(extendedRange(event(1, { ends_at_estimated: true }), typed), { start: at("10T00:00"), end: at("11T12:00") });
    });
});

describe("events with an unknown end", () => {
    it("sort after running events with a known end", () => {
        const unknown = event(1, { ends_at_estimated: true, ends_at: at("11T00:00") });
        const known = event(2, { kind: "personal_freeleech", ends_at: at("15T00:00") });
        assert.deepEqual(groupTrackerEvents([unknown, known]).active.map((e) => e.id), [2, 1]);
        assert.deepEqual(runningByTracker([unknown, known]).get("tracker")?.map((e) => e.id), [2, 1]);
    });
});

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

describe("timelineWindow", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const midnight = (ms: number) => {
        const d = new Date(ms);
        return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0;
    };

    it("covers now and the selection, on local midnights", () => {
        const w = timelineWindow(new Date("2026-12-12T18:00:00Z"), new Date("2026-12-15T18:00:00Z"), now);
        assert.ok(w.start < now.getTime());
        assert.ok(w.end > new Date("2026-12-15T18:00:00Z").getTime());
        assert.ok(midnight(w.start) && midnight(w.end));
    });

    it("is at least the minimum length", () => {
        const w = timelineWindow(now, new Date(now.getTime() + 3_600_000), now, 10);
        assert.ok(w.end - w.start >= 10 * 86_400_000 - 3_600_000);
    });

    it("ends on a midnight when the minimum length spans a clock change", () => {
        const spring = new Date("2026-03-25T12:00:00Z");
        const w = timelineWindow(spring, new Date(spring.getTime() + 3_600_000), spring, 10);
        assert.ok(midnight(w.start) && midnight(w.end));
    });

    it("reaches back to cover a backfilled event", () => {
        const start = new Date("2026-06-01T00:00:00Z");
        const w = timelineWindow(start, new Date("2026-06-03T00:00:00Z"), now);
        assert.ok(w.start <= start.getTime());
        assert.ok(w.end > now.getTime());
    });
});

describe("timelineTicks", () => {
    it("labels every day of a short window", () => {
        const w = timelineWindow(new Date("2026-12-10T12:00:00Z"), new Date("2026-12-11T12:00:00Z"), new Date("2026-12-10T12:00:00Z"));
        const ticks = timelineTicks(w);
        assert.equal(ticks[0], w.start);
        assert.ok(ticks.length >= 10 && ticks.length <= 12);
    });

    it("thins the labels on a long window", () => {
        const now = new Date("2026-12-10T12:00:00Z");
        const w = timelineWindow(new Date("2026-06-01T00:00:00Z"), new Date("2026-06-03T00:00:00Z"), now);
        assert.ok(timelineTicks(w).length <= 13);
    });
});

describe("snapTime", () => {
    it("rounds to the nearest step", () => {
        const q = 15 * 60_000;
        assert.equal(snapTime(Date.UTC(2026, 0, 1, 10, 7), q), Date.UTC(2026, 0, 1, 10, 0));
        assert.equal(snapTime(Date.UTC(2026, 0, 1, 10, 8), q), Date.UTC(2026, 0, 1, 10, 15));
    });
});

describe("freeleechBands", () => {
    const min = at("05T00:00").getTime();
    const max = at("15T00:00").getTime();

    it("cuts events to the window and leaves out those outside it", () => {
        const bands = freeleechBands(
            [
                event(1, { state: "ended", starts_at: at("01T00:00"), ends_at: at("06T00:00") }),
                event(2, { state: "ended", starts_at: at("01T00:00"), ends_at: at("04T00:00") }),
                event(3, { state: "active", kind: "personal_freeleech", starts_at: at("14T00:00"), ends_at: at("20T00:00") }),
            ],
            min,
            max,
        );
        assert.deepEqual(bands, [
            { kind: "freeleech", start: min, end: at("06T00:00").getTime(), startsInWindow: false },
            { kind: "personal_freeleech", start: at("14T00:00").getTime(), end: max, startsInWindow: true },
        ]);
    });

    it("says a band starts in the window when its event starts exactly at the window's start", () => {
        const [band] = freeleechBands([event(1, { state: "ended", starts_at: at("05T00:00"), ends_at: at("06T00:00") })], min, max);
        assert.equal(band.startsInWindow, true);
    });

    it("leaves out upcoming events, even inside the window", () => {
        assert.deepEqual(freeleechBands([event(1, { state: "scheduled" })], min, max), []);
    });

    it("orders bands by start", () => {
        const bands = freeleechBands(
            [
                event(1, { state: "ended", starts_at: at("10T00:00"), ends_at: at("11T00:00") }),
                event(2, { state: "ended", starts_at: at("06T00:00"), ends_at: at("07T00:00") }),
            ],
            min,
            max,
        );
        assert.deepEqual(bands.map((b) => b.start), [at("06T00:00").getTime(), at("10T00:00").getTime()]);
    });
});

describe("runningByTracker", () => {
    it("groups running events by tracker, soonest to end first", () => {
        const running = runningByTracker([
            event(1, { tracker_slug: "a", ends_at: at("14T00:00") }),
            event(2, { tracker_slug: "a", kind: "personal_freeleech", ends_at: at("12T00:00") }),
            event(3, { tracker_slug: "b" }),
        ]);
        assert.deepEqual(running.get("a")?.map((e) => e.id), [2, 1]);
        assert.deepEqual(running.get("b")?.map((e) => e.id), [3]);
    });

    it("leaves out upcoming and ended events, and trackers with nothing running", () => {
        const running = runningByTracker([
            event(1, { tracker_slug: "a", state: "scheduled" }),
            event(2, { tracker_slug: "a", state: "ended" }),
            event(3, { tracker_slug: "b", state: "ended" }),
        ]);
        assert.equal(running.size, 0);
    });
});
