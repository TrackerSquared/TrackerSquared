import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatDuration, formatDetailedDuration, formatDeltaDuration, formatShortDuration, formatRelativeTime } from "./format.ts";

describe("duration formatting utilities", () => {
    describe("formatDuration", () => {
        it("returns '—' for null, undefined, NaN, or negative values", () => {
            assert.equal(formatDuration(undefined), "—");
            assert.equal(formatDuration(null), "—");
            assert.equal(formatDuration(Number.NaN), "—");
            assert.equal(formatDuration(-10), "—");
        });

        it("returns '0s' for 0", () => {
            assert.equal(formatDuration(0), "0s");
        });

        it("formats seconds under a minute", () => {
            assert.equal(formatDuration(45), "45s");
        });

        it("formats minutes", () => {
            assert.equal(formatDuration(60), "1m");
            assert.equal(formatDuration(75), "1m");
        });

        it("formats hours and minutes", () => {
            assert.equal(formatDuration(3600), "1h");
            assert.equal(formatDuration(3665), "1h 1m");
        });

        it("formats days and hours", () => {
            assert.equal(formatDuration(86400), "1d");
            assert.equal(formatDuration(86400 + 7200), "1d 2h");
        });

        it("formats months and days (30-day month approx)", () => {
            const oneMonth = 30 * 86400;
            assert.equal(formatDuration(oneMonth), "1mo");
            assert.equal(formatDuration(oneMonth + 13 * 86400), "1mo 13d");
        });

        it("formats years and months (365-day year approx)", () => {
            const oneYear = 365 * 86400;
            const oneMonth = 30 * 86400;
            assert.equal(formatDuration(oneYear), "1y");
            assert.equal(formatDuration(oneYear + 2 * oneMonth), "1y 2mo");
            // Only top 2 units displayed
            assert.equal(formatDuration(oneYear + 2 * oneMonth + 5 * 86400), "1y 2mo");
        });
    });

    describe("formatDetailedDuration", () => {
        it("returns '—' for null, undefined, NaN, or negative values", () => {
            assert.equal(formatDetailedDuration(undefined), "—");
            assert.equal(formatDetailedDuration(null), "—");
            assert.equal(formatDetailedDuration(Number.NaN), "—");
            assert.equal(formatDetailedDuration(-5), "—");
        });

        it("returns '0 seconds' for 0", () => {
            assert.equal(formatDetailedDuration(0), "0 seconds");
        });

        it("formats singular and plural units accurately", () => {
            assert.equal(formatDetailedDuration(1), "1 second");
            assert.equal(formatDetailedDuration(2), "2 seconds");
            assert.equal(formatDetailedDuration(60), "1 minute");
            assert.equal(formatDetailedDuration(120), "2 minutes");
            assert.equal(formatDetailedDuration(3600), "1 hour");
            assert.equal(formatDetailedDuration(7200), "2 hours");
            assert.equal(formatDetailedDuration(86400), "1 day");
            assert.equal(formatDetailedDuration(172800), "2 days");
        });

        it("joins multiple units with comma and space (top 2 units)", () => {
            assert.equal(formatDetailedDuration(3665), "1 hour, 1 minute");
            const complex = 365 * 86400 + 2 * 30 * 86400 + 4 * 86400 + 5 * 3600 + 6 * 60 + 7;
            assert.equal(
                formatDetailedDuration(complex),
                "1 year, 2 months"
            );
        });
    });

    describe("formatDeltaDuration", () => {
        it("returns dash for null, undefined, or NaN", () => {
            const res = formatDeltaDuration(null);
            assert.equal(res.text, "—");
            assert.equal(res.isPositive, false);
            assert.equal(res.isNegative, false);
            assert.equal(res.isZero, true);

            const resNaN = formatDeltaDuration(Number.NaN);
            assert.equal(resNaN.text, "—");
            assert.equal(resNaN.isZero, true);
        });

        it("returns ±0s for zero delta", () => {
            const res = formatDeltaDuration(0);
            assert.equal(res.text, "±0s");
            assert.equal(res.isPositive, false);
            assert.equal(res.isNegative, false);
            assert.equal(res.isZero, true);
        });

        it("formats positive deltas with leading plus sign", () => {
            const res = formatDeltaDuration(3600);
            assert.equal(res.text, "+1h");
            assert.equal(res.isPositive, true);
            assert.equal(res.isNegative, false);
            assert.equal(res.isZero, false);

            const res2 = formatDeltaDuration(3660);
            assert.equal(res2.text, "+1h 1m");
            assert.equal(res2.isPositive, true);
        });

        it("formats negative deltas with leading minus sign", () => {
            const res = formatDeltaDuration(-86400);
            assert.equal(res.text, "-1d");
            assert.equal(res.isPositive, false);
            assert.equal(res.isNegative, true);
            assert.equal(res.isZero, false);

            const res2 = formatDeltaDuration(-7200);
            assert.equal(res2.text, "-2h");
            assert.equal(res2.isNegative, true);
        });
    });

    describe("formatShortDuration", () => {
        it("returns '—' for null, undefined, NaN, or negative values", () => {
            assert.equal(formatShortDuration(undefined), "—");
            assert.equal(formatShortDuration(null), "—");
            assert.equal(formatShortDuration(Number.NaN), "—");
            assert.equal(formatShortDuration(-10), "—");
        });

        it("returns '0s' for 0", () => {
            assert.equal(formatShortDuration(0), "0s");
        });

        it("formats seconds, minutes, hours", () => {
            assert.equal(formatShortDuration(45), "45s");
            assert.equal(formatShortDuration(60), "1m");
            assert.equal(formatShortDuration(1800), "30m");
            assert.equal(formatShortDuration(3600), "1H");
            assert.equal(formatShortDuration(12 * 3600), "12H");
        });

        it("formats days and weeks", () => {
            assert.equal(formatShortDuration(86400), "1D");
            assert.equal(formatShortDuration(3 * 86400), "3D");
            assert.equal(formatShortDuration(7 * 86400), "1W");
            assert.equal(formatShortDuration(14 * 86400), "2W");
            assert.equal(formatShortDuration(21 * 86400), "3W");
            assert.equal(formatShortDuration(28 * 86400), "4W");
        });

        it("formats months as shortened (e.g. 2M for 2 months)", () => {
            assert.equal(formatShortDuration(30 * 86400), "1M");
            assert.equal(formatShortDuration(60 * 86400), "2M");
            assert.equal(formatShortDuration(90 * 86400), "3M");
            assert.equal(formatShortDuration(180 * 86400), "6M");
        });

        it("formats years as shortened (e.g. 1.5Y for 1 year 6 months)", () => {
            assert.equal(formatShortDuration(365 * 86400), "1Y");
            assert.equal(formatShortDuration(545 * 86400), "1.5Y");
            assert.equal(formatShortDuration(1.5 * 365 * 86400), "1.5Y");
            assert.equal(formatShortDuration(18 * 30 * 86400), "1.5Y");
            assert.equal(formatShortDuration(2 * 365 * 86400), "2Y");
        });
    });
});

describe("formatRelativeTime", () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000 - 1_000);

    it("keeps a single unit by default", () => {
        assert.equal(formatRelativeTime(ago(2 * 24 * 60 + 5 * 60)), "2d ago");
    });

    it("shows two units when precise", () => {
        assert.equal(formatRelativeTime(ago(2 * 24 * 60 + 5 * 60), true), "2d 5h ago");
        assert.equal(formatRelativeTime(ago(3 * 60 + 12), true), "3h 12m ago");
        assert.equal(formatRelativeTime(ago(16 * 24 * 60), true), "2w 2d ago");
    });

    it("goes up to months and years when precise", () => {
        assert.equal(formatRelativeTime(ago(40 * 24 * 60), true), "1mo 1w ago");
        assert.equal(formatRelativeTime(ago(500 * 24 * 60), true), "1y 4mo ago");
    });

    it("drops a zero second unit when precise", () => {
        assert.equal(formatRelativeTime(ago(2 * 24 * 60), true), "2d ago");
        assert.equal(formatRelativeTime(ago(45), true), "45m ago");
    });

    it("still says just now under a minute when precise", () => {
        assert.equal(formatRelativeTime(new Date(Date.now() - 10_000), true), "Just now");
    });
});
