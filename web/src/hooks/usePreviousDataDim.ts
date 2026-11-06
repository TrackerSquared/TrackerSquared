import { useDelayedFlag } from "./useDelayedFlag"

/**
 * Classes for content that may be showing the previous selection's data.
 *
 * When a new range, filter or page is chosen, the old data stays on screen
 * until the new data lands, rather than flashing a skeleton. If that takes
 * more than a moment, the content fades back so it isn't taken for the new
 * answer. Background refreshes of the same data never dim: the data is still
 * right, and the Refresh button's spinner says a reload is running.
 */
export function usePreviousDataDim(showingPrevious: boolean): string {
    const dim = useDelayedFlag(showingPrevious, 150, 300)
    return `transition-opacity duration-150 ${dim ? "opacity-60" : "opacity-100"}`
}
