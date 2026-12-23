import { useState, type KeyboardEvent, type PointerEvent } from "react"
import { useElementSize } from "../../hooks/useElementSize"
import { formatDate } from "../../utils/format"
import { formatLength } from "../../utils/duration"
import { snapTime, timelineTicks, timelineWindow } from "../../utils/trackerEvents"
import { TRACKER_EVENT_KIND_LABELS, TRACKER_EVENT_KIND_SHORT, type TrackerEvent, type TrackerEventKind } from "../../types/trackerEvents"
import { eventEnd } from "./trackerEventsUi"

const MINUTE_MS = 60_000
const SNAP_MS = 15 * MINUTE_MS
const DAY_MS = 86_400_000

// Diagonal stripes: two events at once, and the selection overlapping one.
const BOTH_STRIPES =
    "repeating-linear-gradient(135deg, color-mix(in oklab, var(--success) 60%, transparent) 0 4px, var(--track) 4px 8px)"
const CLASH_STRIPES = "repeating-linear-gradient(135deg, var(--warning) 0 4px, transparent 4px 8px)"

type Grab = "start" | "end" | "both"

interface EventTimelineProps {
    // The range being picked, or null while the fields don't make one.
    selection: { start: Date; end: Date } | null
    // No end has been picked yet: the selection's end is only where its handle
    // waits, so the bar fades out and can't be moved whole.
    openEnd?: boolean
    kind: TrackerEventKind
    // The tracker's other events, drawn behind the selection.
    others: TrackerEvent[]
    now: Date
    // The event of the same kind the selection overlaps, marked on both.
    overlapId?: number
    onChange: (start: Date, end: Date) => void
    disabled?: boolean
}

// A strip of days with the tracker's events on it, and the range being picked
// as a bar whose ends (or middle) can be dragged. Drags snap to 15 minutes;
// the handles also take arrow keys (15 minutes, or a day with Shift).
export function EventTimeline({ selection, openEnd = false, kind, others, now, overlapId, onChange, disabled = false }: EventTimelineProps) {
    // Held still while dragging, so the strip doesn't move under the pointer.
    const { ref: laneRef, size: laneSize } = useElementSize<HTMLDivElement>()
    const [drag, setDrag] = useState<{ grab: Grab; view: { start: number; end: number }; offset: number } | null>(null)

    const fallback = { start: now, end: new Date(now.getTime() + DAY_MS) }
    const view = drag?.view ?? timelineWindow(selection?.start ?? fallback.start, selection?.end ?? fallback.end, now)
    const span = view.end - view.start
    const pct = (ms: number) => `${Math.min(100, Math.max(0, ((ms - view.start) / span) * 100))}%`
    const width = (from: number, to: number) =>
        `${Math.max(0, ((Math.min(to, view.end) - Math.max(from, view.start)) / span) * 100)}%`

    const timeAt = (clientX: number, lane: Element) => {
        const rect = lane.getBoundingClientRect()
        return view.start + ((clientX - rect.left) / rect.width) * span
    }

    const apply = (grab: Grab, start: number, end: number) => {
        if (grab === "start") start = Math.min(start, end - SNAP_MS)
        if (grab === "end") end = Math.max(end, start + SNAP_MS)
        onChange(new Date(start), new Date(end))
    }

    const onPointerDown = (grab: Grab) => (e: PointerEvent<HTMLElement>) => {
        // The bar and its handles sit straight inside the lane.
        const lane = e.currentTarget.parentElement
        if (disabled || !selection || !lane) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag({ grab, view, offset: timeAt(e.clientX, lane) - selection.start.getTime() })
    }

    const onPointerMove = (e: PointerEvent<HTMLElement>) => {
        const lane = e.currentTarget.parentElement
        if (!drag || !selection || !lane) return
        const at = timeAt(e.clientX, lane)
        const start = selection.start.getTime()
        const end = selection.end.getTime()
        if (drag.grab === "start") apply("start", snapTime(at, SNAP_MS), end)
        else if (drag.grab === "end") apply("end", start, snapTime(at, SNAP_MS))
        else {
            const nextStart = snapTime(at - drag.offset, SNAP_MS)
            apply("both", nextStart, nextStart + (end - start))
        }
    }

    const onKeyDown = (grab: Grab) => (e: KeyboardEvent<HTMLElement>) => {
        if (disabled || !selection || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return
        e.preventDefault()
        const step = (e.shiftKey ? DAY_MS : SNAP_MS) * (e.key === "ArrowLeft" ? -1 : 1)
        const start = selection.start.getTime()
        const end = selection.end.getTime()
        apply(grab, grab === "end" ? start : start + step, grab === "start" ? end : end + step)
    }

    const visible = others.filter((e) => e.ends_at.getTime() > view.start && e.starts_at.getTime() < view.end)
    const dragHandlers = { onPointerMove, onPointerUp: () => setDrag(null), onPointerCancel: () => setDrag(null) }
    const ticks = timelineTicks(view)
    const clash = overlapId === undefined ? undefined : others.find((e) => e.id === overlapId)

    // How long the event lasts, written on its bar while the bar has room.
    const length = selection && !openEnd ? formatLength(Math.round((selection.end.getTime() - selection.start.getTime()) / 1000)) : ""
    // Only the part of the bar inside the strip has room for text.
    const barPx =
        selection && laneSize
            ? ((Math.min(selection.end.getTime(), view.end) - Math.max(selection.start.getTime(), view.start)) / span) * laneSize.width
            : 0
    const showLength = !openEnd && barPx >= length.length * 6 + 16

    // Where a site and a personal event run at once, the two are striped
    // together so neither hides the other.
    const both: { key: string; from: number; to: number }[] = []
    visible.forEach((a, i) =>
        visible.slice(i + 1).forEach((b) => {
            const from = Math.max(a.starts_at.getTime(), b.starts_at.getTime())
            const to = Math.min(a.ends_at.getTime(), b.ends_at.getTime())
            if (a.kind !== b.kind && to > from) both.push({ key: `${a.id}-${b.id}`, from, to })
        }),
    )

    return (
        <div className="space-y-1.5 select-none">
            <div className="relative h-4">
                {ticks.map((t) => (
                    <span key={t} className="absolute top-0 text-3xs text-fg-subtle whitespace-nowrap pl-1 border-l border-line" style={{ left: pct(t) }}>
                        {new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
                    </span>
                ))}
            </div>

            <div ref={laneRef} className="relative h-14 rounded-lg bg-well border border-line">
                {ticks.map((t) => (
                    <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-line-subtle" style={{ left: pct(t) }} />
                ))}

                {visible.map((e) => (
                    <span
                        key={e.id}
                        title={`${TRACKER_EVENT_KIND_LABELS[e.kind]}: ${formatDate(e.starts_at, true)} → ${eventEnd(e)}`}
                        className={`absolute top-2 h-3 rounded-full ${
                            e.kind === kind ? (e.state === "ended" ? "bg-success/30" : "bg-success/60") : "bg-track"
                        } ${e.id === clash?.id ? "ring-2 ring-warning" : ""}`}
                        style={{ left: pct(e.starts_at.getTime()), width: width(e.starts_at.getTime(), e.ends_at.getTime()) }}
                    />
                ))}
                {both.map((o) => (
                    <span
                        key={o.key}
                        title="Site and personal freeleech at once"
                        className="absolute top-2 h-3 rounded-full"
                        style={{ left: pct(o.from), width: width(o.from, o.to), backgroundImage: BOTH_STRIPES }}
                    />
                ))}

                <span aria-hidden className="absolute inset-y-0 w-0.5 bg-danger" style={{ left: pct(now.getTime()) }} />

                {selection && (
                    <>
                        <span
                            {...dragHandlers}
                            onPointerDown={openEnd ? undefined : onPointerDown("both")}
                            title={openEnd ? "End date unknown. Drag the right handle to set it." : `${length}. Drag to move.`}
                            className={`absolute top-7 h-5 rounded-full ${openEnd ? "bg-gradient-to-r from-accent to-transparent" : "bg-accent"} touch-none overflow-hidden flex items-center justify-center text-3xs font-bold text-on-solid whitespace-nowrap ${disabled || openEnd ? "" : "cursor-grab active:cursor-grabbing"}`}
                            style={{ left: pct(selection.start.getTime()), width: width(selection.start.getTime(), selection.end.getTime()) }}
                        >
                            {showLength && length}
                        </span>
                        {clash && (
                            // Where it overlaps an event of its kind, striped in the warning colour.
                            <span
                                aria-hidden
                                className="absolute top-7 h-5 rounded-full pointer-events-none"
                                style={{
                                    left: pct(Math.max(selection.start.getTime(), clash.starts_at.getTime())),
                                    width: width(
                                        Math.max(selection.start.getTime(), clash.starts_at.getTime()),
                                        Math.min(selection.end.getTime(), clash.ends_at.getTime()),
                                    ),
                                    backgroundImage: CLASH_STRIPES,
                                }}
                            />
                        )}
                        {(["start", "end"] as const).map((grab) => (
                            <button
                                key={grab}
                                type="button"
                                {...dragHandlers}
                                onPointerDown={onPointerDown(grab)}
                                onKeyDown={onKeyDown(grab)}
                                disabled={disabled}
                                aria-label={
                                    grab === "end" && openEnd
                                        ? "End: not set. Arrow keys set it, starting from 24 hours from now."
                                        : `${grab === "start" ? "Start" : "End"}: ${formatDate(grab === "start" ? selection.start : selection.end, true)}. Arrow keys move it.`
                                }
                                className="absolute top-[26px] -ml-1.5 w-3 h-6 rounded bg-fg ring-2 ring-surface touch-none cursor-ew-resize focus:outline-none focus-visible:ring-focus"
                                style={{ left: pct((grab === "start" ? selection.start : selection.end).getTime()) }}
                            />
                        ))}
                    </>
                )}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-muted">
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-1.5 rounded-full bg-success/60" />{TRACKER_EVENT_KIND_SHORT[kind]}</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-1.5 rounded-full bg-track" />{TRACKER_EVENT_KIND_SHORT[kind === "freeleech" ? "personal_freeleech" : "freeleech"]}</span>
                {both.length > 0 && (
                    <span className="inline-flex items-center gap-1.5"><span className="w-3 h-1.5 rounded-full" style={{ backgroundImage: BOTH_STRIPES }} />Both at once</span>
                )}
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-1.5 rounded-full bg-accent" />This event: drag it or its ends</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3 bg-danger" />Now</span>
            </div>
        </div>
    )
}
