import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { HIDDEN_GRACE_MS, RETRY_MAX_MS, RETRY_MIN_MS, createEventStream, type EventSourceLike, type Visibility } from "./events.ts";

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

// Stands in for document.visibilityState and its visibilitychange event.
class FakeVisibility implements Visibility {
    hidden = false;
    listeners = new Set<() => void>();

    isHidden() {
        return this.hidden;
    }
    onChange(handler: () => void) {
        this.listeners.add(handler);
        return () => this.listeners.delete(handler);
    }
    set(hidden: boolean) {
        this.hidden = hidden;
        this.listeners.forEach((handler) => handler());
    }
}

function setup({ hidden = false } = {}) {
    const sources: FakeSource[] = [];
    const visibility = new FakeVisibility();
    visibility.hidden = hidden;
    const stream = createEventStream(
        "/api/events",
        () => {
            const s = new FakeSource();
            sources.push(s);
            return s;
        },
        visibility,
    );
    const latest = () => sources[sources.length - 1];
    return { stream, sources, latest, visibility };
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

    describe("in a hidden tab", () => {
        it("keeps the stream through a short trip away", () => {
            const { stream, sources, visibility } = setup();
            let reconnects = 0;
            stream.onReconnect(() => reconnects++);
            stream.start();
            sources[0].open();

            visibility.set(true);
            mock.timers.tick(HIDDEN_GRACE_MS - 1_000);
            visibility.set(false);
            mock.timers.tick(HIDDEN_GRACE_MS * 2);

            assert.equal(sources.length, 1);
            assert.equal(sources[0].closed, false);
            assert.equal(reconnects, 0);
        });

        it("lets the stream go once hidden for the grace period", () => {
            const { stream, sources, visibility } = setup();
            stream.start();
            sources[0].open();

            visibility.set(true);
            mock.timers.tick(HIDDEN_GRACE_MS);

            assert.equal(sources[0].closed, true);
            assert.equal(sources.length, 1);
        });

        it("opens again when shown, as a reconnect", () => {
            const { stream, sources, latest, visibility } = setup();
            let reconnects = 0;
            stream.onReconnect(() => reconnects++);
            stream.start();
            sources[0].open();
            visibility.set(true);
            mock.timers.tick(HIDDEN_GRACE_MS);

            visibility.set(false);
            assert.equal(sources.length, 2);
            latest().open();
            assert.equal(reconnects, 1);
        });

        it("still delivers events after reopening", () => {
            const { stream, latest, visibility } = setup();
            const seen: unknown[] = [];
            stream.onEvent("data", (e) => seen.push(e.trackers));
            stream.start();
            latest().open();
            visibility.set(true);
            mock.timers.tick(HIDDEN_GRACE_MS);
            visibility.set(false);
            latest().open();

            latest().send(JSON.stringify({ type: "data", trackers: ["a"] }));
            assert.deepEqual(seen, [["a"]]);
        });

        it("cancels a pending retry once the grace runs out", () => {
            const { stream, sources, visibility } = setup();
            stream.start();
            sources[0].fail();
            visibility.set(true);
            mock.timers.tick(HIDDEN_GRACE_MS);
            const count = sources.length;
            mock.timers.tick(RETRY_MAX_MS * 2);
            assert.equal(sources.length, count, "no retries while let go");
            visibility.set(false);
            assert.equal(sources.length, count + 1);
        });

        it("leaves a pending retry alone when shown again", () => {
            const { stream, sources, visibility } = setup();
            stream.start();
            sources[0].fail();
            visibility.set(true);
            visibility.set(false);
            assert.equal(sources.length, 1, "shown again doesn't open a second stream");
            mock.timers.tick(RETRY_MIN_MS);
            assert.equal(sources.length, 2);
        });

        it("doesn't connect a tab opened in the background until it's shown", () => {
            const { stream, sources, latest, visibility } = setup({ hidden: true });
            let reconnects = 0;
            stream.onReconnect(() => reconnects++);
            stream.start();
            mock.timers.tick(HIDDEN_GRACE_MS * 2);
            assert.equal(sources.length, 0);

            visibility.set(false);
            assert.equal(sources.length, 1);
            latest().open();
            assert.equal(reconnects, 0, "the first open isn't a reconnect");
        });

        it("stops listening for visibility once stopped", () => {
            const { stream, sources, visibility } = setup();
            stream.start();
            sources[0].open();
            visibility.set(true);
            stream.stop();
            assert.equal(visibility.listeners.size, 0);
            visibility.set(false);
            mock.timers.tick(HIDDEN_GRACE_MS * 2);
            assert.equal(sources.length, 1);
        });
    });
});
