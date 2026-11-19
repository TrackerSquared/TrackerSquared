import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyToList, applyToRow, countByTracker, rowsEmptiedByClear, sourceClashes } from "./bulkDatapoints.ts";
import { datapointKey } from "./sources.ts";
import type { TrackerDataPoint } from "../types/tracker";

function point(overrides: Partial<TrackerDataPoint> = {}): TrackerDataPoint {
  return {
    tracker_slug: "t1",
    timestamp: new Date("2026-10-01T12:00:00Z"),
    source: "api",
    upload: null,
    download: null,
    bonus_points: null,
    seeding: null,
    ...overrides,
  };
}

describe("bulk datapoint helpers", () => {
  describe("rowsEmptiedByClear", () => {
    it("finds rows whose only values are being cleared", () => {
      const onlySeeding = point({ seeding: 5 });
      const seedingAndUpload = point({ seeding: 5, upload: 100, source: "qui" });
      const alreadyEmpty = point({ source: "userscript" });
      assert.deepEqual(rowsEmptiedByClear([onlySeeding, seedingAndUpload, alreadyEmpty], ["seeding"]), [
        onlySeeding,
        alreadyEmpty,
      ]);
    });

    it("counts the optional fields as values", () => {
      assert.deepEqual(rowsEmptiedByClear([point({ seeding: 1, tokens: 3 })], ["seeding"]), []);
    });
  });

  describe("sourceClashes", () => {
    it("groups rows from one tracker at the same time", () => {
      const a = point({ source: "api" });
      const b = point({ source: "qui" });
      const otherTracker = point({ tracker_slug: "t2" });
      const otherTime = point({ timestamp: new Date("2026-10-01T12:00:01Z") });
      assert.deepEqual(sourceClashes([a, b, otherTracker, otherTime]), [[a, b]]);
    });
  });

  describe("countByTracker", () => {
    it("counts rows per tracker", () => {
      const counts = countByTracker([point(), point({ source: "qui" }), point({ tracker_slug: "t2" })]);
      assert.deepEqual([...counts], [["t1", 2], ["t2", 1]]);
    });
  });

  describe("applyToRow", () => {
    it("clears fields, or drops the row when nothing is left", () => {
      const row = point({ seeding: 5, upload: 100 });
      assert.deepEqual(applyToRow(row, { action: "clear_fields", fields: ["seeding"] }), { ...row, seeding: null });
      assert.equal(applyToRow(row, { action: "clear_fields", fields: ["seeding", "upload"] }), null);
    });

    it("changes the source and deletes", () => {
      const row = point();
      assert.equal(applyToRow(row, { action: "change_source", source: "qui" })?.source, "qui");
      assert.equal(applyToRow(row, { action: "delete" }), null);
    });
  });

  describe("applyToList", () => {
    it("only touches affected rows and keeps the order", () => {
      const a = point({ upload: 1 });
      const b = point({ upload: 2, source: "qui" });
      const c = point({ upload: 3, source: "userscript" });
      const result = applyToList([a, b, c], new Set([datapointKey(b)]), { action: "delete" });
      assert.deepEqual(result, [a, c]);
    });
  });
});
