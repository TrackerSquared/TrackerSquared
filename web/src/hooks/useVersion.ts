import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";
import type { SystemVersion } from "../types/system";

export interface UseVersionResult {
    version: SystemVersion | null;
    isLoading: boolean;
    error: Error | null;
    refetch: () => void;
}

export function useVersion(): UseVersionResult {
    const { data, isLoading, error, refetch } = useQuery(queries.system.version());
    const reload = useCallback(() => {
        refetch();
    }, [refetch]);
    return { version: data ?? null, isLoading, error, refetch: reload };
}
