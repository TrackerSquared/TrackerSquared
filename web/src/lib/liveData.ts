import { dataArrived } from "../api/invalidation.ts";
import { createDataEventBatcher } from "./dataEventBatcher.ts";

/**
 * Data events from the server, batched into refreshes. LiveEvents feeds it;
 * anything that must not be refreshed under its feet (rows animating out)
 * holds it.
 */
export const liveData = createDataEventBatcher((trackerSlugs) => dataArrived(trackerSlugs));

/**
 * Hold data-event refreshes until the returned function is called, e.g. while
 * rows animate out. Events that arrive meanwhile refresh once it's released.
 */
export function holdDataRefresh(): () => void {
    return liveData.hold();
}
