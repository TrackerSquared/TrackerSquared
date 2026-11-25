import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { BATCH_MS, createDataEventBatcher } from "./dataEventBatcher.ts";

describe("createDataEventBatcher", () => {
    let flushes: string[][];
    const record = (slugs: string[]) => flushes.push([...slugs].sort());

    beforeEach(() => {
        flushes = [];
        mock.timers.enable({ apis: ["setTimeout"] });
    });
    afterEach(() => mock.timers.reset());

    it("flushes everything added within the window together", () => {
        const b = createDataEventBatcher(record);
        b.add(["a"]);
        mock.timers.tick(BATCH_MS / 2);
        b.add(["b"]);
        assert.deepEqual(flushes, []);
        mock.timers.tick(BATCH_MS);
        assert.deepEqual(flushes, [["a", "b"]]);
    });

    it("names each tracker once", () => {
        const b = createDataEventBatcher(record);
        b.add(["a", "a"]);
        b.add(["a", "b"]);
        mock.timers.tick(BATCH_MS);
        assert.deepEqual(flushes, [["a", "b"]]);
    });

    it("starts a new batch after a flush", () => {
        const b = createDataEventBatcher(record);
        b.add(["a"]);
        mock.timers.tick(BATCH_MS);
        b.add(["b"]);
        mock.timers.tick(BATCH_MS);
        assert.deepEqual(flushes, [["a"], ["b"]]);
    });

    it("never flushes an empty batch", () => {
        const b = createDataEventBatcher(record);
        b.add([]);
        mock.timers.tick(BATCH_MS * 4);
        b.hold()();
        assert.deepEqual(flushes, []);
    });

    it("queues while held and flushes on release", () => {
        const b = createDataEventBatcher(record);
        b.add(["a"]);
        const release = b.hold();
        b.add(["b"]);
        mock.timers.tick(BATCH_MS * 4);
        assert.deepEqual(flushes, []);
        release();
        assert.deepEqual(flushes, [["a", "b"]]);
    });

    it("waits for every hold to be released", () => {
        const b = createDataEventBatcher(record);
        const first = b.hold();
        const second = b.hold();
        b.add(["a"]);
        first();
        first(); // releasing twice doesn't count as the second hold
        mock.timers.tick(BATCH_MS * 4);
        assert.deepEqual(flushes, []);
        second();
        assert.deepEqual(flushes, [["a"]]);
    });

    it("batches normally again once released", () => {
        const b = createDataEventBatcher(record);
        b.hold()();
        b.add(["a"]);
        assert.deepEqual(flushes, []);
        mock.timers.tick(BATCH_MS);
        assert.deepEqual(flushes, [["a"]]);
    });

    it("clear drops what was queued", () => {
        const b = createDataEventBatcher(record);
        b.add(["a"]);
        b.clear();
        mock.timers.tick(BATCH_MS * 4);
        assert.deepEqual(flushes, []);
    });
});
