import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SUMMARY_METRICS, parseSummaryOptions, shownMetrics } from "./summaryOptions.ts";

describe("parseSummaryOptions", () => {
  it("shows every metric in the default order when nothing is stored", () => {
    for (const raw of [undefined, {}, { metrics: "all" }]) {
      assert.deepEqual(shownMetrics(parseSummaryOptions(raw)), [...SUMMARY_METRICS]);
    }
  });

  it("keeps the stored order and choices, adding missing metrics at the end", () => {
    const options = parseSummaryOptions({
      metrics: [
        { key: "ratio", shown: true },
        { key: "buffer", shown: false },
        { key: "seedtime", shown: true },
      ],
    });
    assert.deepEqual(
      options.metrics.slice(0, 3),
      [
        { key: "ratio", shown: true },
        { key: "buffer", shown: false },
        { key: "seedtime", shown: true },
      ]
    );
    assert.equal(options.metrics.length, SUMMARY_METRICS.length);
    assert.deepEqual(shownMetrics(options).slice(0, 3), ["ratio", "seedtime", "upload"]);
  });

  it("drops unknown and repeated metrics", () => {
    const options = parseSummaryOptions({
      metrics: [{ key: "tokens" }, { key: "ratio", shown: false }, { key: "ratio", shown: true }, null, "buffer"],
    });
    assert.deepEqual(options.metrics[0], { key: "ratio", shown: false });
    assert.equal(options.metrics.filter((m) => m.key === "ratio").length, 1);
  });

  it("only hides a metric when shown is false", () => {
    const options = parseSummaryOptions({ metrics: [{ key: "ratio", shown: "no" }, { key: "buffer" }] });
    assert.deepEqual(shownMetrics(options).slice(0, 2), ["ratio", "buffer"]);
  });

  it("lets every metric be hidden", () => {
    const options = parseSummaryOptions({ metrics: SUMMARY_METRICS.map((key) => ({ key, shown: false })) });
    assert.deepEqual(shownMetrics(options), []);
  });
});
