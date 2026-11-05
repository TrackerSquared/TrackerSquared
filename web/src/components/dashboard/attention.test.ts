import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summariseFleetHealth } from "./attention.ts";
import type { Source, TrackerWithStats } from "../../types/tracker";

const NOW = Date.parse("2026-11-05T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000);

let nextId = 1;
function tws(name: string, sources: Partial<Source>[], isActive = true): TrackerWithStats {
  const id = nextId++;
  return {
    tracker: { id, name, url: "", slug: name.toLowerCase(), join_date: null, is_active: isActive, last_sync: hoursAgo(0) },
    stats: null,
    sources: sources.map((s) => ({ source: "api", frequency: 3600, status: "ok", last_sync: hoursAgo(1), ...s })),
  };
}

describe("summariseFleetHealth", () => {
  it("counts active and paused trackers, and ignores paused ones otherwise", () => {
    const h = summariseFleetHealth(
      [tws("A", [{}]), tws("B", [{ status: "error" }], false), tws("C", [], false)],
      NOW
    );
    assert.equal(h.activeCount, 1);
    assert.equal(h.pausedCount, 2);
    assert.deepEqual(h.problems, []);
    assert.deepEqual(h.noSources, []);
  });

  it("lists failing trackers before stale ones, then by name", () => {
    const h = summariseFleetHealth(
      [
        tws("Zed", [{ status: "stale", last_sync: hoursAgo(72) }]),
        tws("Bravo", [{ status: "error" }]),
        tws("Alpha", [{ status: "stale", last_sync: hoursAgo(72) }]),
      ],
      NOW
    );
    assert.deepEqual(h.problems.map((e) => e.tracker.name), ["Bravo", "Alpha", "Zed"]);
  });

  it("puts a tracker with both a failing and a stale source with the failing ones", () => {
    const h = summariseFleetHealth(
      [
        tws("Alpha", [{ status: "stale", last_sync: hoursAgo(72) }]),
        tws("Mixed", [
          { source: "userscript", status: "stale", last_sync: hoursAgo(72) },
          { source: "api", status: "error" },
        ]),
      ],
      NOW
    );
    assert.equal(h.problems[0].tracker.name, "Mixed");
  });

  it("separates trackers with no sources and those waiting for a first sync", () => {
    const h = summariseFleetHealth(
      [tws("Empty", []), tws("Fresh", [{ status: "new", last_sync: null }])],
      NOW
    );
    assert.deepEqual(h.noSources.map((t) => t.name), ["Empty"]);
    assert.deepEqual(h.waiting.map((t) => t.name), ["Fresh"]);
    assert.equal(h.oldest, null);
  });

  it("finds the tracker whose newest data is oldest", () => {
    const h = summariseFleetHealth(
      [
        // Newest data 2h ago, even though another source is 10h old.
        tws("Split", [{ last_sync: hoursAgo(10) }, { source: "qui", last_sync: hoursAgo(2) }]),
        tws("Slow", [{ last_sync: hoursAgo(5) }]),
        tws("Quick", [{ last_sync: hoursAgo(1) }]),
        tws("Paused", [{ last_sync: hoursAgo(100) }], false),
      ],
      NOW
    );
    assert.equal(h.oldest?.tracker.name, "Slow");
    assert.equal(h.oldest?.lastSync.getTime(), hoursAgo(5).getTime());
  });
});
