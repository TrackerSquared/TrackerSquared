import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ageFraction, compactAge, summariseFleetHealth, syncRows, syncStats } from "./attention.ts";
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

describe("syncRows", () => {
  it("lists active trackers: failing, stale, waiting, no sources, then healthy stalest first", () => {
    const rows = syncRows(
      [
        tws("Recent", [{ last_sync: hoursAgo(1) }]),
        tws("Old", [{ last_sync: hoursAgo(9) }]),
        tws("Never", [{ status: "new", last_sync: null }]),
        tws("Empty", []),
        tws("Stale", [{ status: "stale", last_sync: hoursAgo(50) }]),
        tws("Failing", [{ status: "error", last_sync: hoursAgo(2) }]),
        tws("Paused", [{ last_sync: hoursAgo(99) }], false),
      ],
      NOW
    );
    assert.deepEqual(rows.map((r) => r.tracker.name), ["Failing", "Stale", "Never", "Empty", "Old", "Recent"]);
    assert.deepEqual(rows.map((r) => r.state), ["error", "stale", "waiting", "none", "ok", "ok"]);
  });

  it("gives each source's age in the usual source order, and the newest", () => {
    const [row] = syncRows(
      [tws("Multi", [{ source: "userscript", last_sync: hoursAgo(5) }, { source: "api", last_sync: hoursAgo(2) }, { source: "qui", last_sync: null, status: "new" }])],
      NOW
    );
    assert.deepEqual(row.sources.map((s) => [s.source, s.ageMs]), [["api", 2 * 3600_000], ["qui", null], ["userscript", 5 * 3600_000]]);
    assert.equal(row.newestAgeMs, 2 * 3600_000);
    assert.equal(row.oldestAgeMs, 5 * 3600_000);
  });

  it("orders healthy trackers by their stalest source, not their freshest", () => {
    const rows = syncRows(
      [
        tws("Steady", [{ last_sync: hoursAgo(10) }, { source: "userscript", last_sync: hoursAgo(10) }]),
        tws("Lagging", [{ last_sync: hoursAgo(0.1) }, { source: "userscript", last_sync: hoursAgo(300) }]),
      ],
      NOW
    );
    assert.deepEqual(rows.map((r) => r.tracker.name), ["Lagging", "Steady"]);
  });

  it("counts a tracker with both failing and stale sources as failing", () => {
    const [row] = syncRows([tws("Mixed", [{ status: "stale" }, { source: "qui", status: "error" }])], NOW);
    assert.equal(row.state, "error");
    assert.equal(row.problems.length, 2);
  });
});

describe("syncStats", () => {
  it("counts out-of-date trackers, recent syncs and fresh userscripts", () => {
    const stats = syncStats(
      syncRows(
        [
          tws("A", [{ last_sync: hoursAgo(0.5) }, { source: "userscript", last_sync: hoursAgo(20) }]),
          tws("B", [{ status: "stale", last_sync: hoursAgo(30) }, { source: "userscript", last_sync: hoursAgo(30) }]),
          tws("C", [{ status: "error", last_sync: hoursAgo(3) }]),
          tws("D", []),
        ],
        NOW
      )
    );
    assert.deepEqual(
      { active: stats.active, outOfDate: stats.outOfDate, syncedLastHour: stats.syncedLastHour, userscriptsLastDay: stats.userscriptsLastDay, userscripts: stats.userscripts },
      { active: 4, outOfDate: 2, syncedLastHour: 1, userscriptsLastDay: 1, userscripts: 2 }
    );
    assert.equal(stats.stalest?.tracker.name, "B");
  });

  it("picks the stalest tracker by its stalest source", () => {
    const stats = syncStats(
      syncRows(
        [
          tws("Steady", [{ last_sync: hoursAgo(10) }]),
          tws("Lagging", [{ last_sync: hoursAgo(0.1) }, { source: "userscript", last_sync: hoursAgo(300) }]),
        ],
        NOW
      )
    );
    assert.equal(stats.stalest?.tracker.name, "Lagging");
    assert.equal(stats.stalest?.ageMs, 300 * 3600_000);
  });
});

describe("ageFraction", () => {
  it("measures every age against the oldest, so they compare", () => {
    const oldest = 20 * 3600_000;
    assert.equal(ageFraction(oldest, oldest), 1);
    assert.equal(ageFraction(5 * 3600_000, oldest), 0.25);
    assert.equal(ageFraction(0, oldest), 0);
  });

  it("stays within the bar", () => {
    assert.equal(ageFraction(10, 0), 0);
    assert.equal(ageFraction(2 * 3600_000, 3600_000), 1);
  });
});

describe("compactAge", () => {
  it("uses the largest whole unit", () => {
    assert.deepEqual(
      [45_000, 12 * 60_000, 20 * 3600_000, 3 * 86400_000, 35 * 86400_000, 130 * 86400_000, 800 * 86400_000].map(compactAge),
      ["45s", "12m", "20h", "3d", "5w", "4mo", "2y"]
    );
  });

  it("never goes over three characters, showing 10 and 11 months as 1y", () => {
    assert.deepEqual(
      [299 * 86400_000, 300 * 86400_000, 340 * 86400_000, 364 * 86400_000, 365 * 86400_000].map(compactAge),
      ["9mo", "1y", "1y", "1y", "1y"]
    );
  });
});
