import { getDefinitions } from "../api/definitions"
import type { Definition } from "../types/tracker"
import { useQuery } from "./useQuery"

// All tracker definitions, shared through the query cache.
export function useDefinitions(): { definitions: Definition[]; isLoading: boolean } {
    const { data, isLoading } = useQuery<Definition[]>("definitions:all", () => getDefinitions(), {
        staleTimeMs: 60_000,
    })
    return { definitions: data ?? [], isLoading }
}
