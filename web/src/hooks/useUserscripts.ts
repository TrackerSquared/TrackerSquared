import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";

export function useUserscripts() {
    const { data, isLoading, refetch } = useQuery(queries.userscripts.list());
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
        await refetch();
    }, [refetch]);

    return {
        scripts,
        hasUserscript,
        // False while loading and when the list couldn't be loaded, so a missing
        // script isn't mistaken for one the server no longer has.
        isLoaded: data !== undefined,
        isLoading,
        refresh,
    };
}
