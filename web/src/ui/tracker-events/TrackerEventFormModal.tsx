import { useState, type FormEvent } from "react"
import { Modal } from "../../components/common/Modal"
import { RangePills } from "../../components/common/RangePills"
import { DurationInput } from "../../components/common/DurationInput"
import { CustomSelect, type CustomSelectOption } from "../../components/common/CustomSelect"
import { Switch } from "../../components/common/Switch"
import { Button } from "../../components/ui/Button"
import { Alert } from "../../components/ui/Alert"
import { FreeleechIcon, WarningIcon } from "../../components/ui/icons"
import { HELP_CLASS, LABEL_CLASS, inputClass } from "../../components/ui/formStyles"
import { useToast } from "../../context/ToastContext"
import { useStoredState } from "../../hooks/useStoredState"
import { useNow } from "../../hooks/useNow"
import { useTrackerEvents } from "../../hooks/useTrackerEvents"
import { createTrackerEvent, isConflictError, updateTrackerEvent } from "../../api/trackerEvents"
import { getApiErrorMessage } from "../../api/client"
import { storageKey } from "../../utils/viewState"
import { formatDate } from "../../utils/format"
import {
    instantToZonedWallTime,
    isValidTimeZone,
    listTimeZones,
    localTimeZone,
    zonedWallTimeToInstant,
} from "../../utils/timezone"
import { findOverlapping, mergedRange, timesProblem } from "../../utils/trackerEvents"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent, type TrackerEventKind } from "../../types/trackerEvents"

// What the modal is for: a new event, or an existing one. An edit can come
// with times already widened, after a new event overlapped it.
export type TrackerEventFormTarget =
    | { mode: "create" }
    | { mode: "edit"; event: TrackerEvent; widenedTo?: { start: Date; end: Date } }

interface TrackerEventFormModalProps {
    trackerSlug: string
    // null keeps the modal closed.
    target: TrackerEventFormTarget | null
    onClose: () => void
}

const LOCAL_ZONE = localTimeZone()
const ZONE_KEY = storageKey("tracker_events", "time_zone")
const parseZone = (v: unknown) => (typeof v === "string" && isValidTimeZone(v) ? v : undefined)

let zoneOptions: CustomSelectOption[] | null = null
function timeZoneOptions(): CustomSelectOption[] {
    zoneOptions ??= listTimeZones().map((zone) => ({
        value: zone,
        label: zone.replaceAll("_", " "),
        description: zone === LOCAL_ZONE ? "Your time zone" : undefined,
    }))
    return zoneOptions
}

const KIND_OPTIONS = (Object.keys(TRACKER_EVENT_KIND_LABELS) as TrackerEventKind[]).map((kind) => ({
    value: kind,
    label: TRACKER_EVENT_KIND_LABELS[kind],
    title: kind === "freeleech" ? "The whole site is freeleech for everyone" : "Freeleech for you only, e.g. bought in a bonus store",
}))

type StartMode = "now" | "at"
type EndMode = "after" | "at"

const START_OPTIONS = [
    { value: "now", label: "Now", title: "Starts when you save" },
    { value: "at", label: "At a time", title: "Starts at a date and time" },
] as const satisfies readonly { value: StartMode; label: string; title: string }[]

const END_OPTIONS = [
    { value: "after", label: "After", title: "Lasts this long from the start" },
    { value: "at", label: "At a time", title: "Ends at a date and time" },
] as const satisfies readonly { value: EndMode; label: string; title: string }[]

const DAY_SECONDS = 86_400

const wholeSecondNow = () => new Date(Math.floor(Date.now() / 1000) * 1000)

export function TrackerEventFormModal({ trackerSlug, target, onClose }: TrackerEventFormModalProps) {
    // The form can switch itself to another event after a 409, so it keeps
    // its own copy of the target, taken afresh each time the modal opens.
    const [current, setCurrent] = useState(target)
    const [openedWith, setOpenedWith] = useState(target)
    if (target !== openedWith) {
        setOpenedWith(target)
        setCurrent(target)
    }
    const [busy, setBusy] = useState(false)

    const editing = current?.mode === "edit"
    return (
        <Modal
            isOpen={target !== null}
            onClose={onClose}
            locked={busy}
            title={editing ? "Edit freeleech event" : "Add freeleech event"}
            subtitle={editing ? TRACKER_EVENT_KIND_LABELS[current.event.kind] : "Record a freeleech period for this tracker"}
            icon={<FreeleechIcon />}
        >
            {current && (
                <TrackerEventForm
                    key={current.mode === "edit" ? `edit-${current.event.id}-${current.widenedTo?.end.getTime() ?? ""}` : "create"}
                    trackerSlug={trackerSlug}
                    target={current}
                    busy={busy}
                    setBusy={setBusy}
                    onSwitch={setCurrent}
                    onDone={onClose}
                />
            )}
        </Modal>
    )
}

interface TrackerEventFormProps {
    trackerSlug: string
    target: TrackerEventFormTarget
    busy: boolean
    setBusy: (busy: boolean) => void
    onSwitch: (target: TrackerEventFormTarget) => void
    onDone: () => void
}

function TrackerEventForm({ trackerSlug, target, busy, setBusy, onSwitch, onDone }: TrackerEventFormProps) {
    const toast = useToast()
    const { refetch } = useTrackerEvents(trackerSlug)
    const [zone, setZone] = useStoredState(ZONE_KEY, LOCAL_ZONE, parseZone)
    // Re-renders the "your time" line while "Now" is picked.
    useNow(30_000)

    const editing = target.mode === "edit" ? target.event : undefined
    const initialStart = target.mode === "edit" ? (target.widenedTo?.start ?? target.event.starts_at) : null
    const initialEnd = target.mode === "edit" ? (target.widenedTo?.end ?? target.event.ends_at) : null

    const [kind, setKind] = useState<TrackerEventKind>(editing?.kind ?? "freeleech")
    const [startMode, setStartMode] = useState<StartMode>(initialStart ? "at" : "now")
    const [startWall, setStartWall] = useState(() => (initialStart ? instantToZonedWallTime(initialStart, zone) : ""))
    const [endMode, setEndMode] = useState<EndMode>(initialEnd ? "at" : "after")
    const [endSeconds, setEndSeconds] = useState<number | null>(DAY_SECONDS)
    const [endWall, setEndWall] = useState(() => (initialEnd ? instantToZonedWallTime(initialEnd, zone) : ""))
    // The times the form opened with, so an untouched field keeps its exact
    // instant even where the zone's clock repeats an hour.
    const [opened] = useState(() => ({ zone, startWall, endWall }))
    const [triggerEvents, setTriggerEvents] = useState(true)

    const [error, setError] = useState<string | null>(null)
    const [overlap, setOverlap] = useState<TrackerEvent | null>(null)
    const [canRetry, setCanRetry] = useState(false)

    const resolveWall = (wall: string, openedWall: string, original: Date | null): Date | null =>
        original && wall === openedWall && zone === opened.zone ? original : zonedWallTimeToInstant(wall, zone)

    // The two instants the form describes right now, or why it can't say.
    function resolve(now: Date): { start: Date; end: Date } | { problem: string } {
        let start: Date
        if (startMode === "now") {
            start = now
        } else {
            if (!startWall) return { problem: "Enter a start time." }
            const at = resolveWall(startWall, opened.startWall, initialStart)
            if (!at) return { problem: `The start time doesn't exist in ${zone}: the clocks go forward then.` }
            start = at
        }

        let end: Date
        if (endMode === "after") {
            if (endSeconds === null) return { problem: "Enter how long it lasts." }
            end = new Date(start.getTime() + endSeconds * 1000)
        } else {
            if (!endWall) return { problem: "Enter an end time." }
            const at = resolveWall(endWall, opened.endWall, initialEnd)
            if (!at) return { problem: `The end time doesn't exist in ${zone}: the clocks go forward then.` }
            end = at
        }
        return { start, end }
    }

    const preview = resolve(wholeSecondNow())
    const usesZone = startMode === "at" || endMode === "at"

    async function save() {
        const now = wholeSecondNow()
        const times = resolve(now)
        const problem = "problem" in times ? times.problem : timesProblem(times.start, times.end, now, editing)
        setOverlap(null)
        setCanRetry(false)
        if (problem || "problem" in times) {
            setError(problem)
            return
        }
        setError(null)

        const input = { kind, starts_at: times.start, ends_at: times.end }
        setBusy(true)
        try {
            if (editing) {
                await updateTrackerEvent(trackerSlug, editing.id, input, triggerEvents)
                toast.success("Freeleech event saved")
            } else {
                await createTrackerEvent(trackerSlug, input, triggerEvents)
                toast.success("Freeleech event added")
            }
            onDone()
        } catch (err) {
            if (isConflictError(err)) {
                // The server names the event it overlaps, but in prose: find
                // it in the list instead. Not finding one means the event
                // changed state while saving, and trying again will do.
                const { data } = await refetch()
                const clash = findOverlapping(data ?? [], kind, times.start, times.end, editing?.id)
                if (clash) {
                    setOverlap(clash)
                } else {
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

    function editOverlapped(clash: TrackerEvent) {
        if ("problem" in preview) return
        onSwitch({
            mode: "edit",
            event: clash,
            widenedTo: mergedRange({ start: clash.starts_at, end: clash.ends_at }, preview),
        })
    }

    const onSubmit = (e: FormEvent) => {
        e.preventDefault()
        void save()
    }

    const wallInput = (value: string, onChange: (v: string) => void, label: string) => (
        <input
            type="datetime-local"
            aria-label={label}
            value={value}
            // Seconds show only when the time has some, so they aren't lost.
            step={value.length > 16 ? 1 : 60}
            onChange={(e) => onChange(e.target.value)}
            disabled={busy}
            className={`${inputClass("md")} w-full`}
        />
    )

    return (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
            {target.mode === "edit" && target.widenedTo && (
                <Alert tone="info">Widened to cover both periods. Check the times, then save.</Alert>
            )}

            {!editing && (
                <div className="space-y-1.5">
                    <span className={LABEL_CLASS}>Kind</span>
                    <RangePills presets={KIND_OPTIONS} value={kind} onChange={setKind} disabled={busy} />
                </div>
            )}

            <div className="space-y-1.5">
                <span className={LABEL_CLASS}>Starts</span>
                <RangePills presets={START_OPTIONS} value={startMode} onChange={setStartMode} disabled={busy} />
                {startMode === "at" && wallInput(startWall, setStartWall, "Start time")}
            </div>

            <div className="space-y-1.5">
                <span className={LABEL_CLASS}>Ends</span>
                <RangePills presets={END_OPTIONS} value={endMode} onChange={setEndMode} disabled={busy} />
                {endMode === "after" ? (
                    <div>
                        <DurationInput value={endSeconds ?? DAY_SECONDS} onChange={setEndSeconds} disabled={busy} />
                    </div>
                ) : (
                    wallInput(endWall, setEndWall, "End time")
                )}
            </div>

            {usesZone && (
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
                    <p className={HELP_CLASS}>
                        Times above are read in this zone. Pick the one the announcement uses: a city, not "CET", so summer time is right.
                    </p>
                </div>
            )}

            <p className="text-xs text-fg-secondary">
                {"problem" in preview ? (
                    <span className="text-fg-muted">{preview.problem}</span>
                ) : (
                    <>
                        <span className="font-semibold">Your time:</span>{" "}
                        {startMode === "now" ? "now" : formatDate(preview.start, true)} → {formatDate(preview.end, true)}
                    </>
                )}
            </p>

            <div className="space-y-1">
                <Switch checked={triggerEvents} onChange={setTriggerEvents} label="Run automations" size="sm" disabled={busy} />
                <p className={HELP_CLASS}>
                    Lets automations react to this event starting or ending. Has no effect until freeleech automation triggers are added.
                </p>
            </div>

            {overlap && (
                <Alert
                    tone="warning"
                    icon={<WarningIcon />}
                    action={
                        <Button size="sm" onClick={() => editOverlapped(overlap)} disabled={"problem" in preview}>
                            Edit that event
                        </Button>
                    }
                >
                    This overlaps the {TRACKER_EVENT_KIND_LABELS[overlap.kind].toLowerCase()} from{" "}
                    {formatDate(overlap.starts_at, true)} to {formatDate(overlap.ends_at, true)}. Edit that event to cover both periods instead.
                </Alert>
            )}

            {error && (
                <Alert
                    tone="error"
                    icon={<WarningIcon />}
                    action={
                        canRetry && (
                            <Button size="sm" onClick={() => void save()}>
                                Retry
                            </Button>
                        )
                    }
                >
                    {error}
                </Alert>
            )}

            <div className="flex justify-end gap-2 pt-1">
                <Button onClick={onDone} disabled={busy}>
                    Cancel
                </Button>
                <Button type="submit" variant="primary" busy={busy}>
                    {editing ? "Save" : "Add event"}
                </Button>
            </div>
        </form>
    )
}
