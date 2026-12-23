import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dayCoverage, dayKey, eventsOnDay, monthWeeks, startOfWeek, trackerCount, weekSegments, yearWeeks } from "./freeleechCalendar.ts";
import type { TrackerEvent, TrackerEventKind, TrackerEventState } from "../../../types/trackerEvents";

// Local times, so the tests hold in any time zone.
let nextId = 1;
function ev(slug: string, start: Date, end: Date, state: TrackerEventState = "ended", kind: TrackerEventKind = "freeleech"): TrackerEvent {
  return { id: nextId++, tracker_slug: slug, kind, state, starts_at: start, ends_at: end, ends_at_estimated: false, created_at: start, updated_at: start };
}

describe("dayKey", () => {
  it("writes the local day, padded", () => {
    assert.equal(dayKey(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
  });
});

describe("startOfWeek", () => {
  it("goes back to Monday, and keeps a Monday", () => {
    assert.equal(dayKey(startOfWeek(new Date(2026, 11, 13, 15))), "2026-12-07"); // a Sunday
    assert.equal(dayKey(startOfWeek(new Date(2026, 11, 7, 9))), "2026-12-07"); // a Monday
  });
});

describe("yearWeeks", () => {
  const weeks = yearWeeks(2026);

  it("runs Monday to Sunday from the week of 1 January to the week of 31 December", () => {
    // 1 January 2026 is a Thursday; 31 December 2026 is a Thursday.
    assert.equal(dayKey(weeks[0][0].date), "2025-12-29");
    assert.equal(dayKey(weeks[weeks.length - 1][6].date), "2027-01-03");
    assert.ok(weeks.every((w) => w.length === 7));
    assert.equal(weeks.length, 53);
  });

  it("marks the days outside the year", () => {
    assert.deepEqual(weeks[0].map((d) => d.inYear), [false, false, false, true, true, true, true]);
    assert.equal(weeks.flat().filter((d) => d.inYear).length, 365);
  });
});

describe("dayCoverage", () => {
  it("puts an event on every day it runs at some point", () => {
    const e = ev("a", new Date(2026, 2, 3, 18), new Date(2026, 2, 5, 9));
    const coverage = dayCoverage([e], 2026);
    assert.deepEqual([...coverage.keys()], ["2026-03-03", "2026-03-04", "2026-03-05"]);
  });

  it("doesn't reach the next day when an event ends at midnight", () => {
    const coverage = dayCoverage([ev("a", new Date(2026, 2, 3, 12), new Date(2026, 2, 4))], 2026);
    assert.deepEqual([...coverage.keys()], ["2026-03-03"]);
  });

  it("keeps to the year asked for", () => {
    const coverage = dayCoverage([ev("a", new Date(2025, 11, 30, 12), new Date(2026, 0, 2, 12))], 2026);
    assert.deepEqual([...coverage.keys()], ["2026-01-01", "2026-01-02"]);
    assert.equal(dayCoverage([ev("a", new Date(2025, 5, 1), new Date(2025, 5, 2))], 2026).size, 0);
  });

  it("lists a day's events in start order, upcoming ones included", () => {
    const later = ev("b", new Date(2026, 6, 1, 12), new Date(2026, 6, 2), "scheduled");
    const earlier = ev("a", new Date(2026, 5, 30), new Date(2026, 6, 1, 18), "ended", "personal_freeleech");
    assert.deepEqual(dayCoverage([later, earlier], 2026).get("2026-07-01")?.map((e) => e.id), [earlier.id, later.id]);
  });
});

describe("trackerCount", () => {
  it("counts each tracker once, whatever kinds it had", () => {
    const day = new Date(2026, 3, 1);
    const next = new Date(2026, 3, 2);
    assert.equal(trackerCount([ev("a", day, next), ev("a", day, next, "ended", "personal_freeleech"), ev("b", day, next)]), 2);
  });
});

describe("monthWeeks", () => {
  it("runs Monday to Sunday from the week of the 1st to the week of the last day", () => {
    // December 2026: Tuesday 1st to Thursday 31st.
    const weeks = monthWeeks(2026, 11);
    assert.equal(weeks.length, 5);
    assert.equal(dayKey(weeks[0][0].date), "2026-11-30");
    assert.equal(dayKey(weeks[4][6].date), "2027-01-03");
    assert.equal(weeks.flat().filter((d) => d.inMonth).length, 31);
  });

  it("has no spare week when the month starts on a Monday", () => {
    // June 2026 starts on a Monday and ends on a Tuesday.
    const weeks = monthWeeks(2026, 5);
    assert.equal(dayKey(weeks[0][0].date), "2026-06-01");
    assert.equal(weeks.length, 5);
  });
});

describe("weekSegments", () => {
  // Monday 7 December 2026.
  const monday = new Date(2026, 11, 7);

  it("places an event inside the week by its days", () => {
    const [s] = weekSegments([ev("a", new Date(2026, 11, 8, 18), new Date(2026, 11, 10, 9))], monday);
    assert.deepEqual([s.startCol, s.span, s.continuesBefore, s.continuesAfter], [1, 3, false, false]);
  });

  it("cuts an event at the week's edges and says it carries on", () => {
    const [s] = weekSegments([ev("a", new Date(2026, 11, 2), new Date(2026, 11, 20))], monday);
    assert.deepEqual([s.startCol, s.span, s.continuesBefore, s.continuesAfter], [0, 7, true, true]);
  });

  it("doesn't reach the next day when an event ends at midnight", () => {
    const [s] = weekSegments([ev("a", new Date(2026, 11, 8, 12), new Date(2026, 11, 10))], monday);
    assert.deepEqual([s.startCol, s.span], [1, 2]);
  });

  it("leaves out events outside the week", () => {
    assert.deepEqual(weekSegments([ev("a", new Date(2026, 11, 1), new Date(2026, 11, 7))], monday), []);
  });

  it("puts overlapping segments in separate lanes and reuses a lane once it's free", () => {
    const long = ev("a", new Date(2026, 11, 7), new Date(2026, 11, 11));
    const overlap = ev("b", new Date(2026, 11, 8), new Date(2026, 11, 9));
    const after = ev("c", new Date(2026, 11, 12), new Date(2026, 11, 13));
    const lanes = new Map(weekSegments([after, overlap, long], monday).map((s) => [s.event.id, s.lane]));
    assert.equal(lanes.get(long.id), 0);
    assert.equal(lanes.get(overlap.id), 1);
    assert.equal(lanes.get(after.id), 0);
  });
});

describe("eventsOnDay", () => {
  it("lists the events running at some point that day, in start order", () => {
    const day = new Date(2026, 11, 8);
    const later = ev("b", new Date(2026, 11, 8, 20), new Date(2026, 11, 9));
    const earlier = ev("a", new Date(2026, 11, 7), new Date(2026, 11, 8, 1));
    const endsAtMidnight = ev("c", new Date(2026, 11, 7), new Date(2026, 11, 8));
    assert.deepEqual(eventsOnDay([later, endsAtMidnight, earlier], day).map((e) => e.id), [earlier.id, later.id]);
  });
});
