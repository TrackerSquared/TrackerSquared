import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { actionProblem, groupActions, lastRun, prowlarrScope } from "./automationSummary.ts";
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
    trackers: lastTriggered.map((t, i) => ({ tracker_slug: `t${i + 1}`, automation_id: 1, last_triggered: t })),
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

  it("looks only at the given tracker", () => {
    // Trackers t1, t2 and t3 in order.
    const auto = automation(["2026-01-01T00:00:00Z", "2026-03-01T00:00:00Z", "0001-01-01T00:00:00Z"]);
    assert.equal(lastRun(auto, "t1")?.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(lastRun(auto, "t3"), null);
    assert.equal(lastRun(auto, "missing"), null);
  });
});

const prowlarr = (action_target: string, action_payload: Record<string, string>): AutomationAction => ({
  action_type: "prowlarr",
  action_target,
  action_payload,
});

describe("prowlarrScope", () => {
  it("is the triggering tracker with no trackers named", () => {
    assert.equal(prowlarrScope(prowlarr("set_tracker_active", { set_active: "false" })), "triggering_tracker");
  });

  it("stays on specific trackers when the last one is removed", () => {
    assert.equal(prowlarrScope(prowlarr("set_tracker_active", { tracker_slugs: "" })), "specific_trackers");
  });

  it("is specific indexers for indexer targets", () => {
    assert.equal(prowlarrScope(prowlarr("set_sync_profile", {})), "specific_indexers");
    assert.equal(prowlarrScope(prowlarr("set_priority", {})), "specific_indexers");
  });
});

describe("actionProblem", () => {
  it("passes complete actions", () => {
    assert.equal(
      actionProblem([
        prowlarr("set_tracker_active", { set_active: "false" }),
        prowlarr("set_tracker_active", { tracker_slugs: "t1,t2" }),
        prowlarr("set_indexer_active", { indexer_ids: "5,6" }),
        { action_type: "tracker", action_target: "claim", action_payload: { tracker_slug: "t1" } },
      ]),
      null
    );
  });

  it("rejects specific trackers with none added", () => {
    assert.equal(actionProblem([prowlarr("set_tracker_active", { tracker_slugs: "" })]), "Action 1: add at least one tracker.");
  });

  it("rejects specific indexers with none added", () => {
    assert.equal(actionProblem([action("notification"), prowlarr("set_indexer_active", { indexer_ids: "" })]), "Action 2: add at least one indexer.");
  });

  it("rejects a priority action with no indexers added", () => {
    assert.equal(actionProblem([prowlarr("set_priority", { indexer_ids: "", priority: "10" })]), "Action 1: add at least one indexer.");
  });

  it("rejects a tracker action with no action chosen", () => {
    assert.equal(
      actionProblem([{ action_type: "tracker", action_target: "", action_payload: { tracker_slug: "t1" } }]),
      "Action 1: choose a tracker action."
    );
  });
});
