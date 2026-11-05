import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { recentFirings } from "./automationFirings.ts";
import type { Automation } from "../../types/automation";

function automation(id: number, links: [trackerId: number, lastTriggered: string][]): Automation {
  return {
    id,
    name: `Auto ${id}`,
    is_enabled: true,
    cooldown_seconds: 0,
    trigger: { operator: "TRUE" },
    actions: [],
    trackers: links.map(([tracker_id, last_triggered]) => ({ tracker_id, automation_id: id, last_triggered })),
  };
}

describe("recentFirings", () => {
  it("lists every automation and tracker pair that has run, newest first", () => {
    const firings = recentFirings(
      [
        automation(1, [
          [10, "2026-11-01T10:00:00Z"],
          [11, "2026-11-03T10:00:00Z"],
        ]),
        automation(2, [[10, "2026-11-02T10:00:00Z"]]),
      ],
      10
    );
    assert.deepEqual(
      firings.map((f) => [f.automation.id, f.trackerId]),
      [
        [1, 11],
        [2, 10],
        [1, 10],
      ]
    );
    assert.equal(firings[0].at.toISOString(), "2026-11-03T10:00:00.000Z");
  });

  it("leaves out links that have never run or have no usable time", () => {
    const firings = recentFirings(
      [
        automation(1, [
          [10, "0001-01-01T00:00:00Z"],
          [11, ""],
          [12, "not a date"],
          [13, "2026-11-01T10:00:00Z"],
        ]),
      ],
      10
    );
    assert.deepEqual(firings.map((f) => f.trackerId), [13]);
  });

  it("copes with an automation that has no trackers", () => {
    const empty = { ...automation(1, []), trackers: null as unknown as Automation["trackers"] };
    assert.deepEqual(recentFirings([empty], 10), []);
  });

  it("keeps only the newest few", () => {
    const firings = recentFirings(
      [
        automation(1, [
          [10, "2026-11-01T10:00:00Z"],
          [11, "2026-11-02T10:00:00Z"],
          [12, "2026-11-03T10:00:00Z"],
        ]),
      ],
      2
    );
    assert.deepEqual(firings.map((f) => f.trackerId), [12, 11]);
  });
});
