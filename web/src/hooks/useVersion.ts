import { queryKeys } from "../api/queryKeys";
import { useCallback } from "react";
import { getVersion } from "../api/system";
import type { SystemVersion } from "../types/system";
import { useQuery } from "./useQuery";

export interface UseVersionResult {
    version: SystemVersion | null;
    isLoading: boolean;
    error: Error | null;
    refetch: () => void;
}

export function useVersion(): UseVersionResult {
    const { data, isLoading, error, refetch } = useQuery<SystemVersion>(queryKeys.system.version(), () => getVersion());
    const reload = useCallback(() => {
        refetch(true);
    }, [refetch]);
    return { version: data ?? null, isLoading, error, refetch: reload };
}
