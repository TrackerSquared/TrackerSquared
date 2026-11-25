import { useEffect } from "react"
import { events } from "../../lib/events"
import { liveData } from "../../lib/liveData"

/**
 * Keeps the app's event stream open while signed in. It sits inside the
 * sign-in gate, so signing out unmounts it and closes the stream. Renders
 * nothing: whatever wants live updates subscribes through lib/events.
 *
 * Data events refresh the trackers they name, batched so a sync over many
 * trackers doesn't refetch once per tracker.
 */
export function LiveEvents() {
    useEffect(() => {
        const offData = events.onEvent("data", ({ trackers }) => {
            if (trackers?.length) liveData.add(trackers)
        })
        events.start()
        return () => {
            events.stop()
            offData()
            liveData.clear()
        }
    }, [])
    return null
}
