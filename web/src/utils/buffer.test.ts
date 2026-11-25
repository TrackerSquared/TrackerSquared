import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bufferOf, bufferRatioOf, uploadAsBuffer } from "./buffer.ts";

const GiB = 1073741824;
const TiB = 1099511627776;

describe("bufferRatioOf", () => {
    it("uses the definition's buffer ratio", () => {
        assert.equal(bufferRatioOf({ buffer_ratio: 0.4 }), 0.4);
        assert.equal(bufferRatioOf({ buffer_ratio: 0.65 }), 0.65);
    });

    it("works at 1.0 when the ratio isn't set", () => {
        assert.equal(bufferRatioOf(undefined), 1);
        assert.equal(bufferRatioOf(null), 1);
        assert.equal(bufferRatioOf({}), 1);
        // Not ratios buffer can be worked out against.
        assert.equal(bufferRatioOf({ buffer_ratio: 0 }), 1);
        assert.equal(bufferRatioOf({ buffer_ratio: -0.5 }), 1);
    });
});

describe("bufferOf", () => {
    it("is upload over the buffer ratio, less download", () => {
        // LST's own example: 400 GiB up, 500 GiB down at 0.4 is 500 GiB.
        assert.equal(bufferOf(400 * GiB, 500 * GiB, 0.4), 500 * GiB);
        // RED at 0.65: 130 GiB up, 100 GiB down is 100 GiB.
        assert.equal(bufferOf(130 * GiB, 100 * GiB, 0.65), 100 * GiB);
    });

    it("is upload less download at 1.0", () => {
        assert.equal(bufferOf(300, 100, 1), 200);
        assert.equal(bufferOf(100, 300, 1), -200);
    });

    it("matches a real LST account over its 10 TiB limit", () => {
        const buffer = bufferOf(5090738836603, 356621872005, 0.4);
        assert.ok(buffer != null && Math.abs(buffer / TiB - 11.2507) < 0.001);
    });

    it("is negative below the buffer ratio", () => {
        // A 0.3 ratio on a 0.4 site.
        assert.equal(bufferOf(30 * GiB, 100 * GiB, 0.4), -25 * GiB);
    });

    it("is null when upload or download is unknown", () => {
        assert.equal(bufferOf(null, 100, 0.4), null);
        assert.equal(bufferOf(100, undefined, 0.4), null);
    });

    it("gives the change in buffer from changes in upload and download", () => {
        const before = bufferOf(400 * GiB, 500 * GiB, 0.4)!;
        const after = bufferOf(440 * GiB, 520 * GiB, 0.4)!;
        assert.equal(bufferOf(40 * GiB, 20 * GiB, 0.4), after - before);
    });

    it("comes out in whole bytes", () => {
        assert.ok(Number.isInteger(bufferOf(1001, 0, 0.65)));
    });
});

describe("uploadAsBuffer", () => {
    it("scales upload by the buffer ratio", () => {
        assert.equal(uploadAsBuffer(100 * GiB, 0.4), 250 * GiB);
        assert.equal(uploadAsBuffer(100 * GiB, 1), 100 * GiB);
    });
});
