import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import { groupTrackerEvents } from "../utils/trackerEvents"

export function useTrackerEvents(trackerSlug: string) {
    const query = useQuery({
        ...queries.tracker.trackerEvents(trackerSlug),
        enabled: trackerSlug !== "",
    })
    const events = useMemo(() => query.data ?? [], [query.data])
    const groups = useMemo(() => groupTrackerEvents(events), [events])

    return {
        events,
        ...groups,
        isLoading: query.isLoading,
        error: query.error,
        refetch: query.refetch,
    }
}
