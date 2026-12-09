import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import { groupTrackerEvents } from "../utils/trackerEvents"

// Until the server pushes event changes, look again every minute while an
// event is running or due, so its state moves on screen.
const OPEN_EVENT_REFETCH_MS = 60_000

export function useTrackerEvents(trackerSlug: string) {
    const query = useQuery({
        ...queries.tracker.trackerEvents(trackerSlug),
        enabled: trackerSlug !== "",
        refetchInterval: (q) => (q.state.data?.some((e) => e.state !== "ended") ? OPEN_EVENT_REFETCH_MS : false),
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
