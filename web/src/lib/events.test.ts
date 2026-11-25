import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { RETRY_MAX_MS, RETRY_MIN_MS, createEventStream, type EventSourceLike } from "./events.ts";

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

// Stands in for EventSource: the test drives it as the browser would.
class FakeSource implements EventSourceLike {
    readyState = CONNECTING;
    onopen: EventSourceLike["onopen"] = null;
    onmessage: EventSourceLike["onmessage"] = null;
    onerror: EventSourceLike["onerror"] = null;
    closed = false;

    close() {
        this.closed = true;
        this.readyState = CLOSED;
    }
    open() {
        this.readyState = OPEN;
        this.onopen?.call(this as unknown as EventSource, new Event("open"));
    }
    send(data: string) {
        this.onmessage?.call(this as unknown as EventSource, { data } as MessageEvent);
    }
    // A dropped connection the browser will retry by itself.
    drop() {
        this.readyState = CONNECTING;
        this.onerror?.call(this as unknown as EventSource, new Event("error"));
    }
    // An HTTP error: the browser gives up.
    fail() {
        this.readyState = CLOSED;
        this.onerror?.call(this as unknown as EventSource, new Event("error"));
    }
}

function setup() {
    const sources: FakeSource[] = [];
    const stream = createEventStream("/api/events", () => {
        const s = new FakeSource();
        sources.push(s);
        return s;
    });
    const latest = () => sources[sources.length - 1];
    return { stream, sources, latest };
}

const notification = { id: 1, type: "info", title: "t", message: "m", is_read: false, created_at: "" };

describe("createEventStream", () => {
    beforeEach(() => {
        mock.timers.enable({ apis: ["setTimeout"] });
        mock.method(console, "warn", () => {});
    });
    afterEach(() => {
        mock.timers.reset();
        mock.restoreAll();
    });

    it("opens nothing until started", () => {
        const { sources } = setup();
        assert.equal(sources.length, 0);
    });

    it("hands each event to the handlers for its type", () => {
        const { stream, latest } = setup();
        const data: unknown[] = [];
        const notes: unknown[] = [];
        stream.onEvent("data", (e) => data.push(e.trackers));
        stream.onEvent("notification", (e) => notes.push(e.notification.id));
        stream.start();
        latest().open();

        latest().send(JSON.stringify({ type: "data", trackers: ["a"] }));
        latest().send(JSON.stringify({ type: "notification", notification }));

        assert.deepEqual(data, [["a"]]);
        assert.deepEqual(notes, [1]);
    });

    it("ignores unknown types and malformed JSON", () => {
        const { stream, latest } = setup();
        const seen: unknown[] = [];
        stream.onEvent("data", (e) => seen.push(e));
        stream.start();
        latest().open();

        latest().send("{not json");
        latest().send(JSON.stringify({ type: "mystery" }));
        latest().send(JSON.stringify({ trackers: ["a"] }));
        latest().send("{}");

        assert.deepEqual(seen, []);
    });

    it("stops delivering to an unsubscribed handler", () => {
        const { stream, latest } = setup();
        const seen: unknown[] = [];
        const off = stream.onEvent("data", (e) => seen.push(e));
        stream.start();
        latest().open();
        off();
        latest().send(JSON.stringify({ type: "data", trackers: ["a"] }));
        assert.deepEqual(seen, []);
    });

    it("shares one connection between starts and closes after the last stop", () => {
        const { stream, sources } = setup();
        stream.start();
        stream.start();
        assert.equal(sources.length, 1);
        stream.stop();
        assert.equal(sources[0].closed, false);
        stream.stop();
        assert.equal(sources[0].closed, true);
        stream.stop(); // an extra stop doesn't go negative
        stream.start();
        assert.equal(sources.length, 2);
    });

    it("the first open isn't a reconnect, later ones are", () => {
        const { stream, latest } = setup();
        let reconnects = 0;
        stream.onReconnect(() => reconnects++);
        stream.start();
        latest().open();
        assert.equal(reconnects, 0);

        // the browser retries a dropped connection on the same EventSource
        latest().drop();
        latest().open();
        assert.equal(reconnects, 1);
    });

    it("a stream reopened after the browser gave up is a reconnect", () => {
        const { stream, latest } = setup();
        let reconnects = 0;
        stream.onReconnect(() => reconnects++);
        stream.start();
        latest().open();
        latest().fail();
        mock.timers.tick(RETRY_MIN_MS);
        latest().open();
        assert.equal(reconnects, 1);
    });

    it("leaves a dropped connection to the browser's own retry", () => {
        const { stream, sources } = setup();
        stream.start();
        sources[0].open();
        sources[0].drop();
        mock.timers.tick(RETRY_MAX_MS * 2);
        assert.equal(sources.length, 1);
        assert.equal(sources[0].closed, false);
    });

    it("retries a stream the browser gave up on, backing off to the max", () => {
        const { stream, sources, latest } = setup();
        stream.start();
        const waits: number[] = [];
        for (let i = 0; i < 6; i++) {
            const before = sources.length;
            latest().fail();
            let waited = 0;
            while (sources.length === before) {
                mock.timers.tick(1_000);
                waited += 1_000;
                if (waited > RETRY_MAX_MS * 2) assert.fail("no retry");
            }
            waits.push(waited);
        }
        assert.deepEqual(waits, [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
        assert.ok(sources.slice(0, -1).every((s) => s.closed), "every failed source is closed");
    });

    it("an open resets the backoff", () => {
        const { stream, sources, latest } = setup();
        stream.start();
        latest().fail();
        mock.timers.tick(RETRY_MIN_MS);
        latest().fail();
        mock.timers.tick(RETRY_MIN_MS * 2);
        latest().open();
        const before = sources.length;
        latest().fail();
        mock.timers.tick(RETRY_MIN_MS);
        assert.equal(sources.length, before + 1);
    });

    it("stop cancels a pending retry", () => {
        const { stream, sources } = setup();
        stream.start();
        sources[0].fail();
        stream.stop();
        mock.timers.tick(RETRY_MAX_MS * 2);
        assert.equal(sources.length, 1);
    });

    it("starting again after a stop is a fresh session, not a reconnect", () => {
        const { stream, latest } = setup();
        let reconnects = 0;
        stream.onReconnect(() => reconnects++);
        stream.start();
        latest().open();
        stream.stop();
        stream.start();
        latest().open();
        assert.equal(reconnects, 0);
    });
});
