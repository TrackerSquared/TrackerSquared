import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupActions, lastRun } from "./automationSummary.ts";
import type { Automation, AutomationAction } from "../../types/automation";

const action = (action_type: AutomationAction["action_type"]): AutomationAction => ({
  action_type,
  action_target: "x",
  action_payload: {},
});

function automation(lastTriggered: string[]): Automation {
  return {
    id: 1,
    name: "a",
    is_enabled: true,
    cooldown_seconds: 0,
    trigger: { operator: "TRUE" },
    actions: [],
    trackers: lastTriggered.map((t, i) => ({ tracker_id: i + 1, automation_id: 1, last_triggered: t })),
  };
}

describe("groupActions", () => {
  it("counts each kind in first-seen order", () => {
    const got = groupActions([action("notification"), action("prowlarr"), action("notification")]);
    assert.deepEqual(got, [
      { type: "notification", count: 2 },
      { type: "prowlarr", count: 1 },
    ]);
  });

  it("is empty with no actions", () => {
    assert.deepEqual(groupActions([]), []);
    assert.deepEqual(groupActions(undefined), []);
  });
});

describe("lastRun", () => {
  it("picks the newest run across trackers", () => {
    const got = lastRun(automation(["2026-01-01T00:00:00Z", "2026-03-01T00:00:00Z", "2026-02-01T00:00:00Z"]));
    assert.equal(got?.toISOString(), "2026-03-01T00:00:00.000Z");
  });

  it("ignores never-run links and bad dates", () => {
    assert.equal(lastRun(automation(["0001-01-01T00:00:00Z", "", "nonsense"])), null);
  });

  it("is null with no trackers", () => {
    assert.equal(lastRun(automation([])), null);
  });
});
