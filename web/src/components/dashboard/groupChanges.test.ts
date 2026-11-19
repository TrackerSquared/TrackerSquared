import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupChanges, groupStats } from "./groupChanges.ts";
import type { GroupEvent, GroupEventType } from "../../types/tracker";

const NOW = Date.parse("2026-11-05T12:00:00Z");
const DAY = 86400_000;
const daysAgo = (d: number) => new Date(NOW - d * DAY);

let nextId = 1;
function ev(trackerSlug: string, type: GroupEventType, to: string, ago: number, from?: string): GroupEvent {
  return { id: nextId++, tracker_slug: trackerSlug, event_type: type, to_group: to, from_group: from ?? null, timestamp: daysAgo(ago) };
}

describe("groupChanges", () => {
  it("lists promotions and demotions newest first, leaving out initial groups", () => {
    const changes = groupChanges([
      ev("t1", "initial", "User", 100),
      ev("t1", "promotion", "Power User", 40, "User"),
      ev("t2", "demotion", "User", 5, "Power User"),
    ]);
    assert.deepEqual(changes.map((c) => c.event.to_group), ["User", "Power User"]);
  });

  it("measures time in the previous group from that tracker's previous event", () => {
    const changes = groupChanges([
      ev("t1", "promotion", "Elite", 10, "Power User"),
      ev("t1", "initial", "User", 100),
      ev("t2", "initial", "User", 30),
      ev("t1", "promotion", "Power User", 40, "User"),
    ]);
    // Elite after 30 days as Power User; Power User after 60 days as User.
    assert.deepEqual(changes.map((c) => c.heldMs), [30 * DAY, 60 * DAY]);
  });

  it("has no time in the previous group when nothing earlier was recorded", () => {
    const [change] = groupChanges([ev("t1", "promotion", "Elite", 3, "Power User")]);
    assert.equal(change.heldMs, null);
  });
});

describe("groupStats", () => {
  it("counts the last 30 days' promotions and demotions, and finds the latest", () => {
    const stats = groupStats(
      [
        ev("t1", "promotion", "Power User", 40, "User"),
        ev("t1", "promotion", "Elite", 10, "Power User"),
        ev("t2", "promotion", "Member", 20, "User"),
        ev("t2", "demotion", "User", 2, "Member"),
      ],
      new Set(["t1", "t2"]),
      NOW
    );
    assert.equal(stats.promotions30d, 2);
    assert.equal(stats.demotions30d, 1);
    assert.equal(stats.latest?.event.to_group, "User");
  });

  it("finds the tracker longest in its current group, of the trackers given", () => {
    const stats = groupStats(
      [
        ev("t1", "initial", "User", 200),
        ev("t1", "promotion", "Power User", 50, "User"),
        ev("t2", "initial", "Member", 120),
        ev("t3", "initial", "Elite", 900),
      ],
      new Set(["t1", "t2"]),
      NOW
    );
    assert.deepEqual(stats.longestHeld, { trackerSlug: "t2", group: "Member", ms: 120 * DAY });
  });

  it("has nothing to report without events", () => {
    const stats = groupStats([], new Set(["t1"]), NOW);
    assert.deepEqual(stats, { promotions30d: 0, demotions30d: 0, latest: null, longestHeld: null });
  });
});
