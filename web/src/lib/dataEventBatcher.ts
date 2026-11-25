/** How long to collect tracker slugs before refreshing them together. */
export const BATCH_MS = 250;

export interface DataEventBatcher {
    /** Queue trackers to refresh. They flush together once the window passes. */
    add(trackerSlugs: Iterable<string>): void;
    /**
     * Hold refreshes, e.g. while rows animate out. Queued trackers wait until
     * every hold is released, then flush at once. Releasing twice is harmless.
     */
    hold(): () => void;
    /** Drop anything queued and any pending flush. */
    clear(): void;
}

/**
 * Collects tracker slugs from data events and hands them to `flush` in one go,
 * each slug once. A sync over many trackers sends an event per tracker in
 * quick succession; batching turns those into a few refreshes, not dozens.
 */
export function createDataEventBatcher(
    flush: (trackerSlugs: string[]) => void,
    delayMs: number = BATCH_MS,
): DataEventBatcher {
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let holds = 0;

    function cancelTimer() {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
    }

    function flushNow() {
        cancelTimer();
        if (pending.size === 0) return;
        const slugs = [...pending];
        pending.clear();
        flush(slugs);
    }

    function schedule() {
        if (timer !== null || holds > 0 || pending.size === 0) return;
        timer = setTimeout(() => {
            timer = null;
            flushNow();
        }, delayMs);
    }

    return {
        add(trackerSlugs) {
            for (const slug of trackerSlugs) pending.add(slug);
            schedule();
        },
        hold() {
            holds++;
            cancelTimer();
            let released = false;
            return () => {
                if (released) return;
                released = true;
                holds--;
                if (holds === 0) flushNow();
            };
        },
        clear() {
            cancelTimer();
            pending.clear();
        },
    };
}
