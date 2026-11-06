import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { Definition } from "../types/tracker"

// All tracker definitions, shared through the query cache.
export function useDefinitions(): { definitions: Definition[]; isLoading: boolean } {
    const { data, isLoading } = useQuery(queries.definitions.list())
    return { definitions: data ?? [], isLoading }
}
