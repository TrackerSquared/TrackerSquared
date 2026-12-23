import { useEffect, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { useToast } from "../../context/ToastContext"
import { FreeleechIcon } from "../../components/tracker/ProgressionIcons"
import { useTrackerEvents } from "../../hooks/useTrackerEvents"
import { useNow } from "../../hooks/useNow"
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard"
import { StatusChip, type StatusTone } from "../../components/ui/StatusChip"
import { Button, IconButton } from "../../components/ui/Button"
import { PencilIcon } from "../../components/ui/icons"
import { ErrorBanner } from "../../components/ui/ErrorBanner"
import { Collapse, DisclosureToggle } from "../../components/common/Disclosure"
import { formatDate } from "../../utils/format"
import { formatLength } from "../../utils/duration"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent, type TrackerEventState } from "../../types/trackerEvents"
import { groupTrackerEvents, hasUnknownEnd } from "../../utils/trackerEvents"
import { TrackerEventEditor } from "./TrackerEventEditor"
import { TrackerEventAddButton } from "./TrackerEventAddButton"
import { AnimatedHeight } from "../../components/common/AnimatedHeight"
import { TrackerEventActionButton } from "./TrackerEventActionButton"
import { EventProgressBar } from "./EventProgressBar"
import { editorTargetKey, eventEnd, eventTiming, trackerEventElementId, TRACKER_EVENTS_SECTION_ID, type TrackerEventEditorTarget } from "./trackerEventsUi"

const STATE_CHIPS: Record<TrackerEventState, { tone: StatusTone; label: string }> = {
    active: { tone: "ok", label: "Active" },
    scheduled: { tone: "accent", label: "Scheduled" },
    ended: { tone: "neutral", label: "Ended" },
}

// Past events shown before "Show all".
const PAST_PREVIEW = 10

// The event a link such as a notification's asks to edit, from ?event=<id>.
const EVENT_PARAM = "event"

// highlightId briefly marks one event's row, e.g. after it's picked in the header.
export function TrackerEventsSection({ trackerSlug, highlightId = null }: { trackerSlug: string; highlightId?: number | null }) {
    const { events, isLoading, error, refetch } = useTrackerEvents(trackerSlug)
    const now = useNow(30_000)

    // The add or edit panel: at the top of the list when adding, in place of
    // the event's row when editing. Both open and close with a height animation.
    const [target, setTarget] = useState<TrackerEventEditorTarget | null>(null)
    const [showPast, setShowPast] = useState(false)
    const [showAllPast, setShowAllPast] = useState(false)

    // ?event=<id> opens that event's editor, once, whether the page just opened
    // or was already open. One missing from the list may only be newer than it,
    // so the list is reloaded before saying it's gone.
    const { info } = useToast()
    const [searchParams, setSearchParams] = useSearchParams()
    const linkedId = searchParams.get(EVENT_PARAM)
    // Where to scroll once ?event= is gone from the URL. The router puts the
    // page back where it was on that change, which would stop a scroll already
    // under way.
    const scrollNext = useRef<{ id: string; block: ScrollLogicalPosition } | null>(null)
    useEffect(() => {
        if (linkedId !== null || !scrollNext.current) return
        const { id, block } = scrollNext.current
        scrollNext.current = null
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block })
    }, [linkedId])
    // The URL changes a moment after it's asked to, and renders in between
    // mustn't open the event again.
    const handledId = useRef<string | null>(null)
    useEffect(() => {
        if (linkedId === null) handledId.current = null
        if (linkedId === null || isLoading || handledId.current === linkedId) return
        let cancelled = false
        const open = async () => {
            const find = (list: TrackerEvent[] | undefined) => list?.find((e) => String(e.id) === linkedId)
            let event = find(events)
            let failed = false
            if (!event) {
                const result = await refetch()
                event = find(result.data)
                failed = result.isError
            }
            if (cancelled) return
            handledId.current = linkedId
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev)
                next.delete(EVENT_PARAM)
                return next
            }, { replace: true, preventScrollReset: true })
            if (event && event.state !== "ended") {
                setTarget({ mode: "edit", event })
                scrollNext.current = { id: trackerEventElementId(event.id), block: "center" }
                return
            }
            // A failed load says so in the section itself.
            if (event) {
                setShowPast(true)
                info("That freeleech has already ended.")
            } else if (!failed) {
                info("That freeleech event no longer exists.")
            }
            scrollNext.current = { id: TRACKER_EVENTS_SECTION_ID, block: "start" }
        }
        void open()
        return () => {
            cancelled = true
        }
    }, [linkedId, isLoading, events, refetch, setSearchParams, info])

    // An event being edited keeps the place it had when editing began, even
    // if it ends or is deleted meanwhile, so the panel isn't moved or dropped
    // and what's typed isn't lost. The panel says what changed.
    const edited = target?.mode === "edit" ? target.event : null
    const listed = edited
        ? [...events.filter((e) => e.id !== edited.id), { ...(events.find((e) => e.id === edited.id) ?? edited), state: edited.state }]
        : events
    const { active, scheduled, ended } = groupTrackerEvents(listed)
    const open = [...active, ...scheduled]
    const past = showAllPast ? ended : ended.slice(0, PAST_PREVIEW)

    const creating = target?.mode === "create"
    const editingId = target?.mode === "edit" ? target.event.id : null
    const editor = (t: TrackerEventEditorTarget) => (
        <TrackerEventEditor
            key={editorTargetKey(t)}
            trackerSlug={trackerSlug}
            target={t}
            latest={t.mode === "edit" ? (events.find((e) => e.id === t.event.id) ?? null) : undefined}
            id={t.mode === "edit" ? trackerEventElementId(t.event.id) : undefined}
            onSwitch={setTarget}
            onDone={() => setTarget(null)}
        />
    )

    const addButton = (
        <TrackerEventAddButton trackerSlug={trackerSlug} events={events} onOpenEditor={setTarget} disabled={creating} />
    )

    const row = (event: TrackerEvent) => (
        <AnimatedHeight key={event.id}>
            {target?.mode === "edit" && editingId === event.id ? (
                editor(target)
            ) : (
                <TrackerEventRow
                    event={event}
                    now={now}
                    highlighted={event.id === highlightId}
                    onEdit={() => setTarget({ mode: "edit", event })}
                    trackerSlug={trackerSlug}
                />
            )}
        </AnimatedHeight>
    )
    // The empty state carries its own Add button.
    const showsEmpty = listed.length === 0 && !error && !creating

    return (
        <div id={TRACKER_EVENTS_SECTION_ID} className="scroll-mt-6">
            <SectionCard
                title="Freeleech"
                icon={<FreeleechIcon />}
                badge={events.length > 0 && <CountBadge count={events.length} noun="event" />}
                actions={!showsEmpty && addButton}
            >
                {isLoading && events.length === 0 ? (
                    <SectionSkeleton />
                ) : (
                    <div className="space-y-3">
                        {error && <ErrorBanner message={`Failed to load freeleech events: ${error.message}`} onAction={() => void refetch()} />}

                        <AnimatedHeight>{target?.mode === "create" && editor(target)}</AnimatedHeight>

                        {listed.length === 0 ? (
                            showsEmpty && (
                                <SectionEmpty
                                    message="No freeleech events recorded. Add one when the tracker announces site freeleech, or when you get personal freeleech."
                                    action={addButton}
                                />
                            )
                        ) : open.length > 0 ? (
                            <div className="space-y-2.5">{open.map(row)}</div>
                        ) : (
                            !creating && <p className="text-sm text-fg-muted">No current or upcoming freeleech.</p>
                        )}

                        {ended.length > 0 && (
                            <div className="space-y-2.5 pt-1">
                                <DisclosureToggle open={showPast} onToggle={() => setShowPast((v) => !v)}>
                                    Past events ({ended.length})
                                </DisclosureToggle>
                                <Collapse open={showPast}>
                                    <div className="space-y-2.5">
                                        {past.map(row)}
                                        {ended.length > PAST_PREVIEW && (
                                            <Button size="sm" variant="ghost" onClick={() => setShowAllPast((v) => !v)}>
                                                {showAllPast ? "Show fewer" : `Show all ${ended.length}`}
                                            </Button>
                                        )}
                                    </div>
                                </Collapse>
                            </div>
                        )}
                    </div>
                )}
            </SectionCard>
        </div>
    )
}

interface TrackerEventRowProps {
    event: TrackerEvent
    now: number
    highlighted?: boolean
    trackerSlug: string
    onEdit: () => void
    // A line above the event, e.g. its tracker where events of several are listed.
    leading?: ReactNode
}

// One event with its state, times and progress, and End now, Edit and Delete.
export function TrackerEventRow({ event, now, highlighted = false, trackerSlug, onEdit, leading }: TrackerEventRowProps) {
    const chip = STATE_CHIPS[event.state]
    const label = TRACKER_EVENT_KIND_LABELS[event.kind]
    const unknownEnd = hasUnknownEnd(event)
    const length = Math.round((event.ends_at.getTime() - event.starts_at.getTime()) / 1000)

    return (
        <div
            id={trackerEventElementId(event.id)}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-well px-4 py-3 transition-shadow duration-500 ${
                highlighted ? "border-accent-line ring-2 ring-accent" : "border-line"
            }`}
        >
            <div className="flex-1 min-w-48 space-y-1.5">
                {leading}
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-fg">{label}</span>
                    <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
                    {!unknownEnd && <span className="text-xs text-fg-muted">{eventTiming(event, now)}</span>}
                </div>
                <p
                    className="text-xs text-fg-secondary tabular-nums"
                    title={`${event.starts_at.toLocaleString()} → ${unknownEnd ? eventEnd(event) : event.ends_at.toLocaleString()}`}
                >
                    {formatDate(event.starts_at, true)} → {eventEnd(event)}
                    {!unknownEnd && <span className="text-fg-muted"> · {formatLength(length)}</span>}
                </p>
                <EventProgressBar event={event} now={now} className="w-full max-w-md" />
            </div>
            <div className="flex items-center gap-1.5">
                {event.state === "active" && <TrackerEventActionButton trackerSlug={trackerSlug} event={event} type="end" />}
                <IconButton size="sm" variant="ghost" icon={<PencilIcon />} aria-label={`Edit ${label.toLowerCase()}`} onClick={onEdit} />
                <TrackerEventActionButton trackerSlug={trackerSlug} event={event} type="delete" />
            </div>
        </div>
    )
}
