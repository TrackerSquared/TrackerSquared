import { queryKeys } from "../api/queryKeys";
import { useCallback } from "react";
import { getUserscripts, type UserscriptMetadata } from "../api/userscripts";
import { useQuery } from "./useQuery";

// The server's userscripts only change with a new build, and every tracker row
// asks about them, so they're shared and kept for a while.
const USERSCRIPTS_STALE = 600_000;

export function useUserscripts() {
    const { data, isLoading, refetch } = useQuery<UserscriptMetadata[]>(queryKeys.userscripts.list(), () => getUserscripts(), {
        staleTimeMs: USERSCRIPTS_STALE,
    });
    const scripts = data ?? [];

    const hasUserscript = useCallback(
        (slug?: string | null): boolean => {
            if (!slug) return false;
            const target = slug.toLowerCase().trim();
            return (data ?? []).some((s) => s.slug === target);
        },
        [data]
    );

    const refresh = useCallback(async () => {
        await refetch(true);
    }, [refetch]);

    return {
        scripts,
        hasUserscript,
        isLoading,
        refresh,
    };
}
