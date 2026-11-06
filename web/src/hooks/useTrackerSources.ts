import { queryKeys } from "../api/queryKeys";
import { getSources } from "../api/sources";
import type { Source } from "../types/tracker";
import { useQuery } from "./useQuery";

// A tracker's sync sources. Enabling, disabling or syncing a source clears
// this key, so every view of it reloads.
export function useTrackerSources(trackerId: number) {
    return useQuery<Source[]>(queryKeys.tracker.sources(trackerId), () => getSources(trackerId), {
        enabled: !Number.isNaN(trackerId),
    });
}
