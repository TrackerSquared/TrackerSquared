import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { freeleechTotals, periodWindow, trackerFrequency } from "./freeleechFrequency.ts";
import type { TrackerEvent, TrackerEventKind, TrackerEventState } from "../../../types/trackerEvents";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const DAY = 86400_000;
// A tracker added long before any window in these tests.
const OLD = (slug: string) => ({ slug, createdAt: at(-1000).getTime() });
const at = (days: number) => new Date(NOW + days * DAY);

let nextId = 1;
function ev(slug: string, start: number, end: number, state: TrackerEventState = "ended", kind: TrackerEventKind = "freeleech"): TrackerEvent {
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

describe("periodWindow", () => {
  it("ends now and goes back 90 or 365 days when events were recorded before that", () => {
    const events = [ev("a", -400, -399)];
    assert.deepEqual(periodWindow("3M", events, NOW), { start: NOW - 90 * DAY, end: NOW, fromFirstEvent: false });
    assert.deepEqual(periodWindow("1y", events, NOW), { start: NOW - 365 * DAY, end: NOW, fromFirstEvent: false });
  });

  it("starts at the first recorded event when the period reaches back before it", () => {
    const events = [ev("a", -60, -59), ev("b", -10, -9)];
    assert.deepEqual(periodWindow("3M", events, NOW), { start: at(-60).getTime(), end: NOW, fromFirstEvent: true });
    assert.deepEqual(periodWindow("1y", events, NOW), { start: at(-60).getTime(), end: NOW, fromFirstEvent: true });
  });

  it("ignores upcoming events when finding the first", () => {
    const window = periodWindow("all", [ev("a", -400, -399), ev("a", -10, -9), ev("a", 5, 6, "scheduled")], NOW);
    assert.deepEqual(window, { start: at(-400).getTime(), end: NOW, fromFirstEvent: true });
  });

  it("covers nothing with no events that have started", () => {
    assert.equal(periodWindow("1y", [], NOW), null);
    assert.equal(periodWindow("all", [ev("a", 5, 6, "scheduled")], NOW), null);
  });
});

describe("trackerFrequency", () => {
  const window = { start: at(-30).getTime(), end: NOW, fromFirstEvent: false };

  it("counts events in the window by kind, leaving out upcoming ones and those outside it", () => {
    const [row] = trackerFrequency(
      [
        ev("a", -20, -19),
        ev("a", -10, -9, "ended", "personal_freeleech"),
        ev("a", -40, -35),
        ev("a", 2, 3, "scheduled"),
        ev("b", -5, -4),
      ],
      [OLD("a")],
      window,
    );
    assert.equal(row.events, 2);
    assert.equal(row.site, 1);
    assert.equal(row.personal, 1);
  });

  it("counts time once where site and personal overlap, and cuts it to the window", () => {
    const [row] = trackerFrequency(
      [
        ev("a", -20, -18),
        ev("a", -19, -17, "ended", "personal_freeleech"),
        // Only its last day is in the window.
        ev("a", -31, -29),
      ],
      [OLD("a")],
      window,
    );
    assert.equal(row.timeMs, 3 * DAY + 1 * DAY);
    assert.equal(row.share, (4 * DAY) / (30 * DAY));
  });

  it("averages and finds the longest of each event's whole length", () => {
    const [row] = trackerFrequency([ev("a", -31, -29), ev("a", -10, -9)], [OLD("a")], window);
    assert.equal(row.longestMs, 2 * DAY);
    assert.equal(row.averageMs, 1.5 * DAY);
  });

  it("takes the median gap between stretches of freeleech, joining overlapping events", () => {
    const [row] = trackerFrequency(
      [
        ev("a", -25, -24),
        ev("a", -24.5, -23, "ended", "personal_freeleech"),
        ev("a", -20, -19),
        ev("a", -10, -9),
        ev("a", -2, -1),
      ],
      [OLD("a")],
      window,
    );
    // Stretches: -25→-23, -20→-19, -10→-9, -2→-1. Gaps: 3, 9, 7 days.
    assert.equal(row.medianGapMs, 7 * DAY);
  });

  it("has no median gap with a single stretch", () => {
    const [row] = trackerFrequency([ev("a", -5, -4), ev("a", -4.5, -3, "ended", "personal_freeleech")], [OLD("a")], window);
    assert.equal(row.medianGapMs, null);
  });

  it("finds the running event ending soonest and the latest to have ended", () => {
    const later = ev("a", -1, 3, "active");
    const sooner = ev("a", -1, 1, "active", "personal_freeleech");
    const last = ev("a", -5, -4);
    const [row] = trackerFrequency([ev("a", -10, -9), last, later, sooner], [OLD("a")], window);
    assert.equal(row.running?.id, sooner.id);
    assert.equal(row.lastEnded?.id, last.id);
  });

  it("gives a row of zeros for a tracker with no events, in the order given", () => {
    const rows = trackerFrequency([ev("b", -5, -4)], [OLD("a"), OLD("b")], window);
    assert.deepEqual(rows.map((r) => r.trackerSlug), ["a", "b"]);
    assert.equal(rows[0].events, 0);
    assert.equal(rows[0].timeMs, 0);
    assert.equal(rows[0].averageMs, null);
    assert.equal(rows[0].running, null);
  });

  it("counts nothing without a window", () => {
    const [row] = trackerFrequency([ev("a", -5, -4)], [OLD("a")], null);
    assert.equal(row.events, 0);
    assert.equal(row.share, 0);
  });
});

describe("freeleechTotals", () => {
  it("counts running events of the trackers given and adds up the window's figures", () => {
    const events = [ev("a", -1, 1, "active"), ev("b", -1, 1, "active"), ev("a", -5, -4)];
    const rows = trackerFrequency(events, [OLD("a")], { start: at(-30).getTime(), end: NOW, fromFirstEvent: false });
    const totals = freeleechTotals(events, rows);
    assert.equal(totals.running, 1);
    assert.equal(totals.events, 2);
    // The running event counts up to now.
    assert.equal(totals.timeMs, 1 * DAY + 1 * DAY);
  });

  it("is all zeros with no trackers", () => {
    assert.deepEqual(freeleechTotals([], []), { running: 0, events: 0, timeMs: 0 });
  });
});

describe("trackerFrequency share for a tracker added during the window", () => {
  const window = { start: at(-30).getTime(), end: NOW, fromFirstEvent: false };

  it("measures the share from when the tracker was added", () => {
    const [row] = trackerFrequency([ev("a", -5, -3)], [{ slug: "a", createdAt: at(-10).getTime() }], window);
    assert.equal(row.fromAdded, true);
    assert.equal(row.share, (2 * DAY) / (10 * DAY));
  });

  it("still counts backfilled events from before it was added, outside the share", () => {
    const [row] = trackerFrequency([ev("a", -20, -18), ev("a", -5, -4)], [{ slug: "a", createdAt: at(-10).getTime() }], window);
    assert.equal(row.events, 2);
    assert.equal(row.timeMs, 3 * DAY);
    assert.equal(row.share, (1 * DAY) / (10 * DAY));
  });

  it("uses the whole window for a tracker added before it", () => {
    const [row] = trackerFrequency([ev("a", -5, -4)], [OLD("a")], window);
    assert.equal(row.fromAdded, false);
    assert.equal(row.share, DAY / (30 * DAY));
  });
});
