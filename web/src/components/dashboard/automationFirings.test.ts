import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { automationStats, cooldownLeft, recentFirings } from "./automationFirings.ts";
import type { Automation } from "../../types/automation";

function automation(id: number, links: [trackerSlug: string, lastTriggered: string][], cooldownSeconds = 0, isEnabled = true): Automation {
  return {
    id,
    name: `Auto ${id}`,
    is_enabled: isEnabled,
    cooldown_seconds: cooldownSeconds,
    trigger: { operator: "TRUE" },
    actions: [],
    trackers: links.map(([tracker_slug, last_triggered]) => ({ tracker_slug, automation_id: id, last_triggered })),
  };
}

describe("recentFirings", () => {
  it("lists every automation and tracker pair that has run, newest first", () => {
    const firings = recentFirings(
      [
        automation(1, [
          ["t10", "2026-11-01T10:00:00Z"],
          ["t11", "2026-11-03T10:00:00Z"],
        ]),
        automation(2, [["t10", "2026-11-02T10:00:00Z"]]),
      ],
      10
    );
    assert.deepEqual(
      firings.map((f) => [f.automation.id, f.trackerSlug]),
      [
        [1, "t11"],
        [2, "t10"],
        [1, "t10"],
      ]
    );
    assert.equal(firings[0].at.toISOString(), "2026-11-03T10:00:00.000Z");
  });

  it("leaves out links that have never run or have no usable time", () => {
    const firings = recentFirings(
      [
        automation(1, [
          ["t10", "0001-01-01T00:00:00Z"],
          ["t11", ""],
          ["t12", "not a date"],
          ["t13", "2026-11-01T10:00:00Z"],
        ]),
      ],
      10
    );
    assert.deepEqual(firings.map((f) => f.trackerSlug), ["t13"]);
  });

  it("copes with an automation that has no trackers", () => {
    const empty = { ...automation(1, []), trackers: null as unknown as Automation["trackers"] };
    assert.deepEqual(recentFirings([empty], 10), []);
  });

  it("keeps only the newest few", () => {
    const firings = recentFirings(
      [
        automation(1, [
          ["t10", "2026-11-01T10:00:00Z"],
          ["t11", "2026-11-02T10:00:00Z"],
          ["t12", "2026-11-03T10:00:00Z"],
        ]),
      ],
      2
    );
    assert.deepEqual(firings.map((f) => f.trackerSlug), ["t12", "t11"]);
  });
});

const NOW = Date.parse("2026-11-05T12:00:00Z");
const hoursAgoIso = (h: number) => new Date(NOW - h * 3600_000).toISOString();

describe("cooldownLeft", () => {
  it("counts down from the last run on that tracker", () => {
    const [f] = recentFirings([automation(1, [["t10", hoursAgoIso(1)]], 4 * 3600)]);
    assert.equal(cooldownLeft(f, NOW), 3 * 3600_000);
  });

  it("is ready once the cooldown has passed", () => {
    const [f] = recentFirings([automation(1, [["t10", hoursAgoIso(5)]], 4 * 3600)]);
    assert.equal(cooldownLeft(f, NOW), 0);
  });

  it("has nothing to count without a cooldown", () => {
    const [f] = recentFirings([automation(1, [["t10", hoursAgoIso(1)]])]);
    assert.equal(cooldownLeft(f, NOW), null);
  });
});

describe("automationStats", () => {
  it("counts runs in the last day, pairs cooling down, and enabled automations", () => {
    const automations = [
      automation(1, [["t10", hoursAgoIso(1)], ["t11", hoursAgoIso(30)]], 4 * 3600),
      automation(2, [["t10", hoursAgoIso(2)]], 4 * 3600, false),
      automation(3, []),
    ];
    const stats = automationStats(automations, recentFirings(automations), NOW);
    // The disabled automation isn't cooling down: it won't run either way.
    assert.deepEqual(stats, { firedLastDay: 2, coolingDown: 1, enabled: 2, total: 3 });
  });
});
