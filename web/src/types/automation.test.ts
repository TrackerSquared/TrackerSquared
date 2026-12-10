import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  containsTrackerEventChange,
  hasTimerTrigger,
  isFreeleechTrigger,
  isGroupTrigger,
  type Trigger,
} from "./automation.ts";

const started: Trigger = { operator: "event_started", kind: "freeleech" };
const ended: Trigger = { operator: "event_ended", kind: "personal_freeleech" };
const active: Trigger = { operator: "event_active", kind: "freeleech" };
const hasFreeleech: Trigger = { operator: "has_freeleech" };
const ratio: Trigger = { operator: "<", metric: "ratio", amount: 1 };

describe("isFreeleechTrigger", () => {
  it("is true for the four freeleech nodes", () => {
    for (const t of [started, ended, active, hasFreeleech]) assert.equal(isFreeleechTrigger(t), true, t.operator);
  });
  it("is false for other nodes and nothing", () => {
    for (const t of [ratio, { operator: "AND", triggers: [started] } as Trigger, { operator: "TRUE" } as Trigger]) {
      assert.equal(isFreeleechTrigger(t), false, t.operator);
    }
    assert.equal(isFreeleechTrigger(null), false);
  });
  it("isn't mistaken for a group", () => {
    for (const t of [started, ended, active, hasFreeleech]) assert.equal(isGroupTrigger(t), false, t.operator);
  });
});

describe("containsTrackerEventChange", () => {
  it("finds a start or end at any depth", () => {
    assert.equal(containsTrackerEventChange(started), true);
    assert.equal(containsTrackerEventChange({ operator: "AND", triggers: [ratio, ended] }), true);
    assert.equal(
      containsTrackerEventChange({ operator: "OR", triggers: [ratio, { operator: "AND", triggers: [hasFreeleech, started] }] }),
      true,
    );
  });
  it("ignores the conditions, which may be negated", () => {
    assert.equal(containsTrackerEventChange({ operator: "AND", triggers: [active, hasFreeleech, ratio] }), false);
    assert.equal(containsTrackerEventChange({ operator: "NOT", triggers: [hasFreeleech] }), false);
    assert.equal(containsTrackerEventChange(undefined), false);
  });
});

describe("hasTimerTrigger", () => {
  it("doesn't count freeleech nodes as timers", () => {
    assert.equal(hasTimerTrigger({ operator: "AND", triggers: [started, hasFreeleech] }), false);
  });
  it("still finds a trigger time beside them", () => {
    const at: Trigger = { operator: ">=", metric: "trigger_time", amount: "2026-12-10T12:00:00Z" };
    assert.equal(hasTimerTrigger({ operator: "AND", triggers: [started, at] }), true);
  });
});
