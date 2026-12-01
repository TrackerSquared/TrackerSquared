import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, normalizeQueryRange, presetRangeDays, presetRangeStart, rangeFromSetting, rangeLabel, rangePresetsWithDefault, customRangeLabel } from "./ranges.ts";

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
    assert.equal(rangeLabel("all"), "Current");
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

describe("presetRangeDays", () => {
  it("gives the days each quick range and its aliases cover", () => {
    assert.equal(presetRangeDays("1d"), 1);
    assert.equal(presetRangeDays("24h"), 1);
    assert.equal(presetRangeDays("1w"), 7);
    assert.equal(presetRangeDays("7d"), 7);
    assert.equal(presetRangeDays("1M"), 30);
    assert.equal(presetRangeDays("1m"), 30);
    assert.equal(presetRangeDays("30d"), 30);
  });

  it("has no length for Current or a custom range", () => {
    assert.equal(presetRangeDays("all"), null);
    assert.equal(presetRangeDays(""), null);
    assert.equal(presetRangeDays(undefined), null);
  });
});

describe("presetRangeStart", () => {
  const now = new Date("2026-11-06T12:00:00Z");

  it("counts back from now by the range's days", () => {
    assert.equal(presetRangeStart("1d", now)?.toISOString(), "2026-11-05T12:00:00.000Z");
    assert.equal(presetRangeStart("1w", now)?.getTime(), now.getTime() - 7 * DAY_MS);
    assert.equal(presetRangeStart("1M", now)?.getTime(), now.getTime() - 30 * DAY_MS);
  });

  it("has no start for Current or a custom range", () => {
    assert.equal(presetRangeStart("all", now), undefined);
    assert.equal(presetRangeStart("", now), undefined);
  });
});

describe("customRangeLabel", () => {
    const now = new Date(2026, 11, 1, 12, 0);

    it("ends in now without an end", () => {
        assert.match(customRangeLabel(new Date(2026, 10, 3), null, now), / – now$/);
    });

    it("shows times for a range within one day", () => {
        const label = customRangeLabel(new Date(2026, 10, 3, 8, 30), new Date(2026, 10, 3, 17, 45), now);
        assert.match(label, /,.*–/);
        assert.doesNotMatch(label, / – /);
    });

    it("shows the year only when it isn't this year", () => {
        assert.match(customRangeLabel(new Date(2025, 10, 3), new Date(2025, 10, 9), now), /2025/);
        assert.doesNotMatch(customRangeLabel(new Date(2026, 10, 3), new Date(2026, 10, 9), now), /2026/);
    });
});
