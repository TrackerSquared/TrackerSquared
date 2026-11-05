import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeQueryRange, rangeFromSetting, rangeLabel, rangePresetsWithDefault } from "./ranges.ts";

describe("normalizeQueryRange", () => {
  it("maps aliases onto API values", () => {
    assert.equal(normalizeQueryRange("1m"), "1M");
    assert.equal(normalizeQueryRange("30d"), "1M");
    assert.equal(normalizeQueryRange("7d"), "1w");
    assert.equal(normalizeQueryRange("24h"), "1d");
  });

  it("leaves other values alone", () => {
    assert.equal(normalizeQueryRange("6h"), "6h");
    assert.equal(normalizeQueryRange("all"), "all");
    assert.equal(normalizeQueryRange(undefined), "");
  });
});

describe("rangeFromSetting", () => {
  it("turns the stored month into the API value", () => {
    assert.equal(rangeFromSetting("1m"), "1M");
    assert.equal(rangeFromSetting("1w"), "1w");
    assert.equal(rangeFromSetting("1d"), "1d");
  });
});

describe("rangeLabel", () => {
  it("labels presets and their aliases the same", () => {
    assert.equal(rangeLabel("1d"), "24h");
    assert.equal(rangeLabel("24h"), "24h");
    assert.equal(rangeLabel("1w"), "7d");
    assert.equal(rangeLabel("1M"), "30d");
    assert.equal(rangeLabel("1m"), "30d");
    assert.equal(rangeLabel("all"), "All-Time");
  });

  it("shows ranges without a preset as they are", () => {
    assert.equal(rangeLabel("6h"), "6h");
  });
});

describe("rangePresetsWithDefault", () => {
  it("marks only the default preset", () => {
    const presets = rangePresetsWithDefault("1m");
    assert.deepEqual(
      presets.map((p) => p.title.endsWith("(default)")),
      [false, false, true]
    );
  });
});
