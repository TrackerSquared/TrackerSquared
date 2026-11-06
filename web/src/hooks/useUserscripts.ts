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
        isLoading,
        refresh,
    };
}
