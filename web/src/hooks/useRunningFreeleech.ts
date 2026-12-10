import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import { runningByTracker } from "../utils/trackerEvents"
import type { TrackerEvent } from "../types/trackerEvents"

// For trackers with nothing running, so memoised rows get the same array each time.
export const NO_RUNNING_EVENTS: TrackerEvent[] = []

// Every tracker's running freeleech, by slug, from the all-trackers event
// list. Each tracker's list keeps its identity until the events change, so
// memoised rows that take one don't re-render meanwhile.
export function useRunningFreeleech(): Map<string, TrackerEvent[]> {
    const { data } = useQuery(queries.trackerEvents.list())
    return useMemo(() => runningByTracker(data ?? []), [data])
}
