import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";

// A tracker's sync sources. Enabling, disabling or syncing a source marks
// them stale, so every view of them reloads.
export function useTrackerSources(trackerId: number) {
    return useQuery({ ...queries.tracker.sources(trackerId), enabled: !Number.isNaN(trackerId) });
}
