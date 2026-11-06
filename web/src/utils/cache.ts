import { invalidate, queryClient } from "../lib/queryClient";

/**
 * Temporary facade so existing call sites keep working while they move to
 * TanStack Query. Deleted once everything calls the query client directly.
 */
export const queryCache = {
    invalidate,
    invalidatePrefix: (prefix: string) => invalidate(prefix),
    clear: () => queryClient.clear(),
};

export default queryCache;
