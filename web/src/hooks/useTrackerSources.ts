import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";

// A tracker's sync sources. Enabling, disabling or syncing a source marks
// them stale, so every view of them reloads.
export function useTrackerSources(trackerSlug: string) {
    return useQuery({ ...queries.tracker.sources(trackerSlug), enabled: trackerSlug !== "" });
}
