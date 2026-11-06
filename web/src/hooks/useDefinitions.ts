import { queryKeys } from "../api/queryKeys"
import { getDefinitions } from "../api/definitions"
import type { Definition } from "../types/tracker"
import { useQuery } from "./useQuery"

// All tracker definitions, shared through the query cache.
export function useDefinitions(): { definitions: Definition[]; isLoading: boolean } {
    const { data, isLoading } = useQuery<Definition[]>(queryKeys.definitions.list(), () => getDefinitions(), {
        staleTimeMs: 60_000,
    })
    return { definitions: data ?? [], isLoading }
}
