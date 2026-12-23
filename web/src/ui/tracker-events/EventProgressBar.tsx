import type { TrackerEvent } from "../../types/trackerEvents"
import { hasUnknownEnd } from "../../utils/trackerEvents"

// How far through its time an event is, by its stored state: a filling bar
// while it runs, an empty outline before it starts, and a full, quieter bar
// once it has ended. With an unknown end there's no telling how far through it
// is, so the bar fades out instead. Width comes from className.
export function EventProgressBar({ event, now, className = "" }: { event: TrackerEvent; now: number; className?: string }) {
    if (event.state === "scheduled") {
        return <span aria-hidden className={`block h-1.5 rounded-full ring-1 ring-inset ring-line-strong ${className}`} />
    }
    if (hasUnknownEnd(event)) {
        return (
            <span role="img" aria-label="End date unknown" className={`block h-1.5 rounded-full bg-track overflow-hidden ${className}`}>
                <span className="block h-full rounded-full bg-gradient-to-r from-success to-transparent" />
            </span>
        )
    }
    const start = event.starts_at.getTime()
    const through = event.state === "ended" ? 1 : Math.min(1, Math.max(0, (now - start) / (event.ends_at.getTime() - start)))
    return (
        <span
            role="img"
            aria-label={event.state === "ended" ? "Ended" : `${Math.round(through * 100)}% through`}
            className={`block h-1.5 rounded-full bg-track overflow-hidden ${className}`}
        >
            <span
                className={`block h-full rounded-full ${event.state === "ended" ? "bg-success/40" : "bg-success"}`}
                style={{ width: `${through * 100}%` }}
            />
        </span>
    )
}
