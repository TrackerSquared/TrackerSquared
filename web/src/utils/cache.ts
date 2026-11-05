interface CacheEntry<T> {
    data: T;
    timestamp: number;
    staleTimeMs: number;
    maxAgeMs: number;
}

type Listener = () => void;

interface FetchOptions {
    forceRefresh?: boolean;
    staleTimeMs?: number;
    maxAgeMs?: number;
}

export const DEFAULT_STALE_TIME = 180_000; // 3 minutes
export const DEFAULT_MAX_AGE = 900_000;    // 15 minutes

/**
 * Keys are ":"-separated segments, e.g. "tracker_stats:1:1w". A string pattern
 * matches the key itself and every key nested under it, so "tracker_stats:1"
 * matches "tracker_stats:1:1w" but not "tracker_stats:10:1w", and "trackers"
 * does not match "trackers_with_stats:...". A pattern ending in ":" matches
 * only the nested keys.
 */
export function keyMatches(key: string, pattern: string): boolean {
    if (key === pattern) return true;
    return key.startsWith(pattern.endsWith(":") ? pattern : `${pattern}:`);
}

class InMemoryCache {
    private cache = new Map<string, CacheEntry<unknown>>();
    private inFlight = new Map<string, Promise<unknown>>();
    private listeners = new Set<{ pattern?: string | RegExp; callback: Listener }>();

    /**
     * Retrieve cached value if present and within max age.
     * If allowStale is false, only returns value if within staleTimeMs.
     */
    get<T>(key: string, allowStale = true): T | null {
        const entry = this.cache.get(key);
        if (!entry) return null;

        const age = Date.now() - entry.timestamp;
        if (age > entry.maxAgeMs) {
            this.cache.delete(key);
            return null;
        }

        if (!allowStale && age > entry.staleTimeMs) {
            return null;
        }

        return entry.data as T;
    }

    /**
     * Check if a cached entry exists and is older than its staleTimeMs.
     */
    isStale(key: string): boolean {
        const entry = this.cache.get(key);
        if (!entry) return true;
        const age = Date.now() - entry.timestamp;
        return age > entry.staleTimeMs;
    }

    /**
     * Check if a valid, unexpired key exists in the cache.
     */
    has(key: string, allowStale = true): boolean {
        return this.get(key, allowStale) !== null;
    }

    /**
     * Store a value with custom or default staleTime and maxAge.
     */
    set<T>(
        key: string,
        data: T,
        staleTimeMs = DEFAULT_STALE_TIME,
        maxAgeMs = DEFAULT_MAX_AGE
    ): void {
        this.cache.set(key, {
            data,
            timestamp: Date.now(),
            staleTimeMs,
            maxAgeMs,
        });
        this.notify(key);
    }

    /**
     * Fetch with cache and in-flight request deduplication.
     * Supports Stale-While-Revalidate: if cached data is present,
     * returns it immediately and revalidates in the background if stale.
     */
    async fetchWithCache<T>(
        key: string,
        fetcher: () => Promise<T>,
        options: FetchOptions = {}
    ): Promise<T> {
        const {
            forceRefresh = false,
            staleTimeMs = DEFAULT_STALE_TIME,
            maxAgeMs = DEFAULT_MAX_AGE,
        } = options;

        if (forceRefresh) {
            this.invalidate(key);
        } else {
            const cached = this.get<T>(key, true);
            if (cached !== null) {
                // If stale, trigger background revalidation without blocking
                if (this.isStale(key) && !this.inFlight.has(key)) {
                    this.executeFetch(key, fetcher, staleTimeMs, maxAgeMs).catch((err) => {
                        console.warn(`Background revalidation failed for ${key}:`, err);
                    });
                }
                return cached;
            }
        }

        // Check if an identical request is already in-flight
        const existingPromise = this.inFlight.get(key);
        if (existingPromise) {
            return existingPromise as Promise<T>;
        }

        return this.executeFetch(key, fetcher, staleTimeMs, maxAgeMs);
    }

    private async executeFetch<T>(
        key: string,
        fetcher: () => Promise<T>,
        staleTimeMs: number,
        maxAgeMs: number
    ): Promise<T> {
        const promise = (async () => {
            try {
                const data = await fetcher();
                this.set(key, data, staleTimeMs, maxAgeMs);
                return data;
            } finally {
                this.inFlight.delete(key);
            }
        })();

        this.inFlight.set(key, promise);
        return promise;
    }

    /**
     * Invalidate one or more keys matching a string pattern (see keyMatches) or RegExp.
     * If no pattern is provided, invalidates the entire cache.
     */
    invalidate(pattern?: string | RegExp): void {
        if (!pattern) {
            this.cache.clear();
            this.notify();
            return;
        }

        for (const key of Array.from(this.cache.keys())) {
            if (typeof pattern === "string") {
                if (keyMatches(key, pattern)) {
                    this.cache.delete(key);
                }
            } else if (pattern.test(key)) {
                this.cache.delete(key);
            }
        }
        this.notify(pattern);
    }

    /**
     * Invalidate a key and every key nested under it (see keyMatches).
     */
    invalidatePrefix(prefix: string): void {
        this.invalidate(prefix);
    }

    /**
     * Clear all cached entries and pending request trackers.
     */
    clear(): void {
        this.cache.clear();
        this.inFlight.clear();
        this.notify();
    }

    /**
     * Subscribe to cache changes matching an optional key pattern.
     */
    subscribe(pattern: string | RegExp | undefined, callback: Listener): () => void {
        const entry = { pattern, callback };
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    private notify(changedKeyOrPattern?: string | RegExp): void {
        for (const { pattern, callback } of this.listeners) {
            if (!pattern || !changedKeyOrPattern) {
                callback();
            } else if (typeof pattern === "string") {
                if (
                    typeof changedKeyOrPattern === "string" &&
                    (keyMatches(changedKeyOrPattern, pattern) || keyMatches(pattern, changedKeyOrPattern))
                ) {
                    callback();
                } else if (changedKeyOrPattern instanceof RegExp && changedKeyOrPattern.test(pattern)) {
                    callback();
                }
            } else if (pattern instanceof RegExp) {
                if (typeof changedKeyOrPattern === "string" && pattern.test(changedKeyOrPattern)) {
                    callback();
                } else {
                    callback();
                }
            }
        }
    }
}

export const queryCache = new InMemoryCache();
export default queryCache;
