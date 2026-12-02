import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";
import type { ChangelogEntry } from "../types/system";

export interface UseChangelogResult {
    entries: ChangelogEntry[] | null;
    isLoading: boolean;
    error: Error | null;
}

export function useChangelog(): UseChangelogResult {
    const { data, isLoading, error } = useQuery(queries.system.changelog());
    return { entries: data ?? null, isLoading, error };
}
