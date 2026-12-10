import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dayCoverage, dayKey, startOfWeek, trackerCount, yearWeeks } from "./freeleechCalendar.ts";
import type { TrackerEvent, TrackerEventKind, TrackerEventState } from "../../../types/trackerEvents";

// Local times, so the tests hold in any time zone.
let nextId = 1;
function ev(slug: string, start: Date, end: Date, state: TrackerEventState = "ended", kind: TrackerEventKind = "freeleech"): TrackerEvent {
  return { id: nextId++, tracker_slug: slug, kind, state, starts_at: start, ends_at: end, created_at: start, updated_at: start };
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
