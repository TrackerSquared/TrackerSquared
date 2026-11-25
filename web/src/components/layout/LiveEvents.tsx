import { useEffect } from "react"
import { events } from "../../lib/events"

/**
 * Keeps the app's event stream open while signed in. It sits inside the
 * sign-in gate, so signing out unmounts it and closes the stream. Renders
 * nothing: whatever wants live updates subscribes through lib/events.
 */
export function LiveEvents() {
    useEffect(() => {
        events.start()
        return () => events.stop()
    }, [])
    return null
}
