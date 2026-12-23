import { useState, type FormEvent } from "react"
import { RangePills } from "../../components/common/RangePills"
import { CustomSelect } from "../../components/common/CustomSelect"
import { Switch } from "../../components/common/Switch"
import { Button } from "../../components/ui/Button"
import { Alert } from "../../components/ui/Alert"
import { WarningIcon } from "../../components/ui/icons"
import { LABEL_CLASS, inputClass } from "../../components/ui/formStyles"
import { useToast } from "../../context/ToastContext"
import { useStoredState } from "../../hooks/useStoredState"
import { useNow } from "../../hooks/useNow"
import { useTrackerEvents } from "../../hooks/useTrackerEvents"
import { createTrackerEvent, isConflictError, updateTrackerEvent } from "../../api/trackerEvents"
import { getApiErrorMessage } from "../../api/client"
import { storageKey } from "../../utils/viewState"
import {
    instantToZonedWallTime,
    isValidTimeZone,
    localTimeZone,
    zonedWallTimeToInstant,
} from "../../utils/timezone"
import { extendedRange, findOverlapping, hasUnknownEnd, timesProblem } from "../../utils/trackerEvents"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent, type TrackerEventKind } from "../../types/trackerEvents"
import { EventTimeline } from "./EventTimeline"
import { EVENT_LENGTH_PRESETS, HOUR_MS, timeZoneOptions, wholeMinuteNow, type TrackerEventEditorTarget } from "./trackerEventsUi"

const LOCAL_ZONE = localTimeZone()
const ZONE_KEY = storageKey("tracker_events", "time_zone")
const parseZone = (v: unknown) => (typeof v === "string" && isValidTimeZone(v) ? v : undefined)

const KIND_OPTIONS = (Object.keys(TRACKER_EVENT_KIND_LABELS) as TrackerEventKind[]).map((kind) => ({
    value: kind,
    label: TRACKER_EVENT_KIND_LABELS[kind],
    title: kind === "freeleech" ? "The whole site is freeleech for everyone" : "Freeleech for you only, e.g. bought in a bonus store",
}))

interface TrackerEventEditorProps {
    trackerSlug: string
    target: TrackerEventEditorTarget
    // The edited event as the list has it now: null once it's gone. Says so
    // when it changed while the editor was open.
    latest?: TrackerEvent | null
    // The id the panel takes in place of its event's row, so it can be scrolled to.
    id?: string
    // Opens another target, e.g. turning an overlapping add into extending.
    onSwitch: (target: TrackerEventEditorTarget) => void
    onDone: () => void
}

// The add and edit panel, shown in the Freeleech section: a timeline to drag
// the times on, and the same times as fields, read in a chosen time zone.
export function TrackerEventEditor({ trackerSlug, target, latest, id, onSwitch, onDone }: TrackerEventEditorProps) {
    const toast = useToast()
    const { events, refetch } = useTrackerEvents(trackerSlug)
    const [zone, setZone] = useStoredState(ZONE_KEY, LOCAL_ZONE, parseZone)
    const now = new Date(useNow(30_000))

    const editing = target.mode === "edit" ? target.event : undefined
    const extending = target.mode === "edit" ? target.extending : undefined
    // The tracker doesn't say when it ends, so the end starts empty for the
    // user to fill in. Saving the server's guess would make it the real end.
    const needsEnd = editing !== undefined && !extending && hasUnknownEnd(editing)
    // The length presets add to the end already there.
    const addsToEnd = editing !== undefined && !needsEnd
    const [initial] = useState(() => {
        if (extending) return extending
        if (target.mode === "edit") return { start: target.event.starts_at, end: target.event.ends_at }
        if (target.times) return target.times
        const start = wholeMinuteNow()
        return { start, end: new Date(start.getTime() + 24 * HOUR_MS) }
    })

    const [kind, setKind] = useState<TrackerEventKind>(editing?.kind ?? (target.mode === "create" ? target.kind : undefined) ?? "freeleech")
    const [startWall, setStartWall] = useState(() => instantToZonedWallTime(initial.start, zone))
    const [endWall, setEndWall] = useState(() => (needsEnd ? "" : instantToZonedWallTime(initial.end, zone)))
    // The times the editor opened with, so an untouched field keeps its exact
    // instant even where the zone's clock repeats an hour.
    // Extending starts from widened times, which aren't the event's own: no
    // zone matches "", so they're always read from the fields.
    const [opened] = useState(() => ({ zone: extending ? "" : zone, startWall, endWall }))
    const [triggerEvents, setTriggerEvents] = useState(extending?.triggerEvents ?? true)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [canRetry, setCanRetry] = useState(false)

    const read = (wall: string, openedWall: string, original: Date, what: string): Date | string => {
        if (!wall) return `Enter ${what} time.`
        if (wall === openedWall && zone === opened.zone) return original
        return zonedWallTimeToInstant(wall, zone) ?? `The ${what} time doesn't exist in ${zone}: the clocks go forward then.`
    }
    const start = read(startWall, opened.startWall, initial.start, "a start")
    const end = read(endWall, opened.endWall, initial.end, "an end")
    const times = typeof start === "string" || typeof end === "string" ? null : { start, end }
    const problem =
        typeof start === "string"
            ? start
            : typeof end === "string"
              ? needsEnd && !endWall ? "The tracker doesn't say when this ends. Enter an end time." : end
              : timesProblem(start, end, now, latest ?? editing)
    const overlap = times ? findOverlapping(events, kind, times.start, times.end, editing?.id) : undefined
    // A new event overlapping one of its kind is the same freeleech, so the
    // editor offers to extend that one instead. An edit that overlaps can't be saved.
    const merge = overlap && times && !editing ? extendedRange(overlap, times) : undefined
    const mergeChanges =
        merge && overlap && (hasUnknownEnd(overlap) ||
            merge.start.getTime() !== overlap.starts_at.getTime() ||
            merge.end.getTime() !== overlap.ends_at.getTime())

    const setTimes = (s: Date, e: Date) => {
        setStartWall(instantToZonedWallTime(s, zone))
        setEndWall(instantToZonedWallTime(e, zone))
        setError(null)
    }

    // With no end entered yet, the timeline draws the event to 24 hours from now.
    // Moving the end handle sets the end; moving the start leaves the end empty.
    const openRange =
        needsEnd && !endWall && typeof start !== "string"
            ? { start, end: new Date(Math.max(Math.floor(now.getTime() / 60_000) * 60_000, start.getTime()) + 24 * HOUR_MS) }
            : null
    const onDrag = (s: Date, e: Date) => {
        if (openRange && e.getTime() === openRange.end.getTime()) {
            setStartWall(instantToZonedWallTime(s, zone))
            setError(null)
        } else {
            setTimes(s, e)
        }
    }

    const gone = editing !== undefined && latest === null
    const moved = editing !== undefined && latest && latest.state !== editing.state ? latest.state : null

    async function save() {
        if (!times || problem || overlap || gone || busy) return
        setError(null)
        setCanRetry(false)
        setBusy(true)
        try {
            const input = { kind, starts_at: times.start, ends_at: times.end }
            if (editing) {
                await updateTrackerEvent(trackerSlug, editing.id, input, triggerEvents)
                toast.success(extending ? `${TRACKER_EVENT_KIND_LABELS[editing.kind]} extended` : "Freeleech event saved")
            } else {
                await createTrackerEvent(trackerSlug, input, triggerEvents)
                toast.success("Freeleech event added")
            }
            onDone()
        } catch (err) {
            if (isConflictError(err)) {
                // An overlap the list didn't know about shows once it's
                // reloaded. Without one, the event changed state while saving.
                const { data } = await refetch()
                if (!findOverlapping(data ?? [], kind, times.start, times.end, editing?.id)) {
                    setError(getApiErrorMessage(err, "The event changed while saving."))
                    setCanRetry(true)
                }
            } else {
                setError(getApiErrorMessage(err, "Failed to save the event."))
            }
        } finally {
            setBusy(false)
        }
    }

    // Turns adding into editing the overlapped event, widened to cover both:
    // the panel moves to that event's row, and nothing is saved until Save.
    // Its button is keyed apart from Save: if React reused the element, the
    // click that switches modes would land on a submit button and save.
    function extendInstead() {
        if (!overlap || !merge) return
        onSwitch({ mode: "edit", event: overlap, extending: { ...merge, triggerEvents } })
    }

    const onSubmit = (e: FormEvent) => {
        e.preventDefault()
        void save()
    }

    const wallInput = (label: string, value: string, onChange: (v: string) => void) => (
        <label className="space-y-1.5">
            <span className={LABEL_CLASS}>{label}</span>
            <input
                type="datetime-local"
                value={value}
                // Seconds show only when the time has some, so they aren't lost.
                step={value.length > 16 ? 1 : 60}
                onChange={(e) => {
                    onChange(e.target.value)
                    setError(null)
                }}
                disabled={busy}
                className={`${inputClass("md")} w-full`}
            />
        </label>
    )

    return (
        <form id={id} onSubmit={onSubmit} noValidate className="rounded-xl border border-accent-line bg-well p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {editing ? (
                    <span className="text-sm font-semibold text-fg">
                        {extending ? "Extending" : "Editing"} {TRACKER_EVENT_KIND_LABELS[editing.kind].toLowerCase()}
                    </span>
                ) : (
                    <RangePills presets={KIND_OPTIONS} value={kind} onChange={setKind} disabled={busy} />
                )}
                {/* Adding starts from now, and so does an end that isn't known
                    yet. Other edits usually mean the event was extended, so
                    they add to the end. Ended events are history. */}
                {editing?.state !== "ended" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-2xs font-bold text-fg-subtle uppercase tracking-wider mr-1">{addsToEnd ? "Extend" : needsEnd ? "Ends in" : "From now"}</span>
                        {EVENT_LENGTH_PRESETS.map((p) => (
                            <Button
                                key={p.label}
                                size="sm"
                                disabled={busy || (addsToEnd && !times) || (needsEnd && typeof start === "string")}
                                onClick={() => {
                                    if (needsEnd) {
                                        if (typeof start !== "string") setTimes(start, new Date(wholeMinuteNow().getTime() + p.ms))
                                    } else if (editing) {
                                        if (times) setTimes(times.start, new Date(times.end.getTime() + p.ms))
                                    } else {
                                        const s = wholeMinuteNow()
                                        setTimes(s, new Date(s.getTime() + p.ms))
                                    }
                                }}
                            >
                                {addsToEnd ? `+${p.label}` : p.label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>

            <EventTimeline
                selection={times ?? openRange}
                openEnd={openRange !== null}
                kind={kind}
                others={events.filter((e) => e.id !== editing?.id)}
                now={now}
                overlapId={overlap?.id}
                onChange={onDrag}
                disabled={busy}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {wallInput("Starts", startWall, setStartWall)}
                {wallInput("Ends", endWall, setEndWall)}
                <div className="space-y-1.5">
                    <span className={LABEL_CLASS}>Time zone</span>
                    <CustomSelect
                        value={zone}
                        onChange={setZone}
                        options={timeZoneOptions()}
                        searchable
                        searchPlaceholder="Search zones, e.g. Paris"
                        size="md"
                        disabled={busy}
                        aria-label="Time zone"
                    />
                </div>
            </div>

            {gone && <Alert tone="warning" icon={<WarningIcon />}>This event was deleted while you were editing it.</Alert>}
            {moved && (
                <Alert tone="info">
                    This event is now {moved} on the server. Saving still applies, as long as the times only move it forward.
                </Alert>
            )}

            {problem && <p className="text-xs text-warning-fg">{problem}</p>}

            {error && (
                <Alert
                    tone="error"
                    icon={<WarningIcon />}
                    action={canRetry && <Button size="sm" onClick={() => void save()}>Retry</Button>}
                >
                    {error}
                </Alert>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
                <Switch
                    checked={triggerEvents}
                    onChange={setTriggerEvents}
                    label="Run automations"
                    size="sm"
                    disabled={busy}
                    title="Lets automations react to this event starting or ending. Has no effect until freeleech automation triggers are added."
                />
                <div className="flex gap-2">
                    <Button onClick={onDone} disabled={busy}>
                        Cancel
                    </Button>
                    {merge && overlap ? (
                        <Button key="extend" variant="primary" onClick={extendInstead} disabled={busy || !mergeChanges}>
                            {hasUnknownEnd(overlap)
                                ? `Set when the ${TRACKER_EVENT_KIND_LABELS[overlap.kind].toLowerCase()} ends instead`
                                : mergeChanges
                                  ? `Extend ${TRACKER_EVENT_KIND_LABELS[overlap.kind].toLowerCase()} instead`
                                  : `Already covered by the ${TRACKER_EVENT_KIND_LABELS[overlap.kind].toLowerCase()}`}
                        </Button>
                    ) : (
                        <Button key="save" type="submit" variant="primary" busy={busy} disabled={!times || Boolean(problem) || Boolean(overlap) || gone}>
                            {overlap ? "Overlaps another event" : editing ? "Save" : "Add event"}
                        </Button>
                    )}
                </div>
            </div>
        </form>
    )
}
