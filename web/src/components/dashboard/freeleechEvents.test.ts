import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { freeleechStats, widgetEvents } from "./freeleechEvents.ts";
import type { TrackerEvent, TrackerEventKind, TrackerEventState } from "../../types/trackerEvents";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const DAY = 86400_000;
const at = (days: number) => new Date(NOW + days * DAY);

let nextId = 1;
function ev(state: TrackerEventState, start: number, end: number, kind: TrackerEventKind = "freeleech", slug = "t1"): TrackerEvent {
  return {
    id: nextId++,
    tracker_slug: slug,
    kind,
    state,
    starts_at: at(start),
    ends_at: at(end),
    ends_at_estimated: false,
    created_at: at(start),
    updated_at: at(start),
  };
}

describe("widgetEvents", () => {
  it("lists running, then upcoming, then ended events", () => {
    const ended = ev("ended", -10, -8);
    const scheduled = ev("scheduled", 2, 4);
    const active = ev("active", -1, 1);
    assert.deepEqual(widgetEvents([ended, scheduled, active]).map((e) => e.id), [active.id, scheduled.id, ended.id]);
  });

  it("orders running by soonest end, upcoming by soonest start and ended by latest end", () => {
    const runLate = ev("active", -1, 3, "freeleech", "a");
    const runSoon = ev("active", -2, 1, "freeleech", "b");
    const nextLate = ev("scheduled", 5, 6);
    const nextSoon = ev("scheduled", 1, 9);
    const endedOld = ev("ended", -20, -19);
    const endedNew = ev("ended", -5, -4);
    assert.deepEqual(
      widgetEvents([endedOld, nextLate, runLate, endedNew, nextSoon, runSoon]).map((e) => e.id),
      [runSoon.id, runLate.id, nextSoon.id, nextLate.id, endedNew.id, endedOld.id],
    );
  });

  it("is empty with no events", () => {
    assert.deepEqual(widgetEvents([]), []);
  });
});

describe("freeleechStats", () => {
  it("counts running events and picks the soonest end and next start", () => {
    const runLate = ev("active", -1, 3, "freeleech", "a");
    const runSoon = ev("active", -2, 1, "personal_freeleech", "b");
    const nextSoon = ev("scheduled", 1, 2);
    const nextLate = ev("scheduled", 4, 5);
    const stats = freeleechStats([runLate, nextLate, runSoon, nextSoon], NOW);
    assert.equal(stats.running, 2);
    assert.equal(stats.endingSoonest?.id, runSoon.id);
    assert.equal(stats.nextStart?.id, nextSoon.id);
  });

  it("skips running events with an unknown end when picking the soonest end", () => {
    const unknown = { ...ev("active", -1, 0.1, "freeleech", "a"), ends_at_estimated: true };
    const known = ev("active", -1, 3, "freeleech", "b");
    const stats = freeleechStats([unknown, known], NOW);
    assert.equal(stats.running, 2);
    assert.equal(stats.endingSoonest?.id, known.id);
    assert.equal(freeleechStats([unknown], NOW).endingSoonest, null);
  });

  it("counts events that started in the last 30 days, running or ended, but not upcoming", () => {
    const stats = freeleechStats(
      [
        ev("active", -1, 1),
        ev("ended", -29, -28),
        ev("ended", -31, -30),
        ev("scheduled", 1, 2),
      ],
      NOW,
    );
    assert.equal(stats.started30d, 2);
  });

  it("has nothing running or upcoming with no events", () => {
    assert.deepEqual(freeleechStats([], NOW), { running: 0, endingSoonest: null, nextStart: null, started30d: 0 });
  });
});
