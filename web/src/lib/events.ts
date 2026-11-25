import { SERVER_EVENT_TYPES, type ServerEvent, type ServerEventType } from "../types/events.ts";

/** The parts of EventSource the stream uses, so tests can stand in a fake. */
export type EventSourceLike = Pick<EventSource, "readyState" | "onopen" | "onmessage" | "onerror" | "close">;

// EventSource.CLOSED, written out so this module loads where EventSource doesn't exist.
const CLOSED = 2;

/** First wait before reopening a stream the browser gave up on; doubles up to the max. */
export const RETRY_MIN_MS = 5_000;
export const RETRY_MAX_MS = 60_000;

/**
 * How long a hidden tab keeps its stream. Long enough to cover a trip to a
 * tracker's site while the userscript syncs, so the data is already fresh on
 * the way back; short enough that background tabs don't hold connections.
 */
export const HIDDEN_GRACE_MS = 60_000;

/** Whether the tab is hidden, and a way to hear when that changes. */
export interface Visibility {
    isHidden(): boolean;
    onChange(handler: () => void): () => void;
}

const documentVisibility: Visibility = {
    isHidden: () => document.visibilityState === "hidden",
    onChange(handler) {
        document.addEventListener("visibilitychange", handler);
        return () => document.removeEventListener("visibilitychange", handler);
    },
};

type EventOf<T extends ServerEventType> = Extract<ServerEvent, { type: T }>;

export interface EventStream {
    /** Open the stream. Calls are counted, and it closes once every start is stopped. */
    start(): void;
    stop(): void;
    /** Run `handler` for each event of this type. Returns a function that unsubscribes. */
    onEvent<T extends ServerEventType>(type: T, handler: (event: EventOf<T>) => void): () => void;
    /**
     * Run `handler` each time the stream opens again after having been open.
     * Anything sent while it was closed was missed, so refetch what it covers.
     */
    onReconnect(handler: () => void): () => void;
}

/**
 * The one server-sent events connection for this tab. Everything that wants
 * live updates subscribes here rather than opening its own: over HTTP/1.1 a
 * browser shares about six connections per server across every tab, and each
 * open stream holds one for good.
 *
 * The browser reconnects by itself after a dropped connection. It gives up
 * after an HTTP error (the stream ends CLOSED), so that case is retried here,
 * backing off from RETRY_MIN_MS to RETRY_MAX_MS. A signed-out session stops
 * the retries: the next ordinary request's 401 swaps the app for the sign-in
 * screen, which unmounts whatever started the stream.
 *
 * Each open stream holds one of those few connections, so a tab hidden for
 * HIDDEN_GRACE_MS lets its stream go, and opens it again when it's shown.
 * That counts as a reconnect, so whatever it missed is refetched then. A tab
 * opened in the background connects the first time it's shown.
 */
export function createEventStream(
    url: string,
    openSource: (url: string) => EventSourceLike,
    visibility: Visibility = documentVisibility,
): EventStream {
    const handlers = new Map<ServerEventType, Set<(event: ServerEvent) => void>>();
    const reconnectHandlers = new Set<() => void>();
    let users = 0;
    let source: EventSourceLike | null = null;
    let hasOpened = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = RETRY_MIN_MS;
    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
    let offVisibility: (() => void) | null = null;

    function dispatch(raw: string) {
        let event: ServerEvent;
        try {
            event = JSON.parse(raw);
        } catch {
            console.warn("ignoring malformed server event", raw);
            return;
        }
        if (!SERVER_EVENT_TYPES.includes(event?.type)) {
            console.warn("ignoring unknown server event", raw);
            return;
        }
        handlers.get(event.type)?.forEach((handler) => handler(event));
    }

    function connect() {
        const es = openSource(url);
        source = es;
        es.onopen = () => {
            retryDelay = RETRY_MIN_MS;
            if (hasOpened) reconnectHandlers.forEach((handler) => handler());
            hasOpened = true;
        };
        es.onmessage = (message) => dispatch(message.data);
        es.onerror = () => {
            // Still connecting means the browser is retrying on its own.
            if (source !== es || es.readyState !== CLOSED) return;
            es.close();
            source = null;
            retryTimer = setTimeout(() => {
                retryTimer = null;
                connect();
            }, retryDelay);
            retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
        };
    }

    function disconnect() {
        if (retryTimer !== null) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }
        source?.close();
        source = null;
    }

    function cancelHiddenTimer() {
        if (hiddenTimer !== null) {
            clearTimeout(hiddenTimer);
            hiddenTimer = null;
        }
    }

    // Open, or waiting to retry: either way it isn't let go.
    const isLive = () => source !== null || retryTimer !== null;

    function visibilityChanged() {
        if (visibility.isHidden()) {
            if (isLive() && hiddenTimer === null) {
                hiddenTimer = setTimeout(() => {
                    hiddenTimer = null;
                    disconnect();
                }, HIDDEN_GRACE_MS);
            }
            return;
        }
        cancelHiddenTimer();
        if (!isLive()) connect();
    }

    return {
        start() {
            users++;
            if (users > 1) return;
            offVisibility = visibility.onChange(visibilityChanged);
            if (!visibility.isHidden()) connect();
        },
        stop() {
            if (users === 0) return;
            users--;
            if (users > 0) return;
            offVisibility?.();
            offVisibility = null;
            cancelHiddenTimer();
            disconnect();
            // A later start (signing in again) is a fresh session, not a reconnect.
            hasOpened = false;
            retryDelay = RETRY_MIN_MS;
        },
        onEvent(type, handler) {
            let set = handlers.get(type);
            if (!set) {
                set = new Set();
                handlers.set(type, set);
            }
            const h = handler as (event: ServerEvent) => void;
            set.add(h);
            return () => set.delete(h);
        },
        onReconnect(handler) {
            reconnectHandlers.add(handler);
            return () => reconnectHandlers.delete(handler);
        },
    };
}

/** The app's stream. Nothing connects until `start()`. */
export const events = createEventStream("/api/events", (url) => new EventSource(url));
