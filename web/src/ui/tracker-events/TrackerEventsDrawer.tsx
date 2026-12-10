import { useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import type { Tracker } from "../../types/tracker"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent, type TrackerEventKind, type TrackerEventState } from "../../types/trackerEvents"
import { groupTrackerEvents } from "../../utils/trackerEvents"
import { trackerLabel, trackerPath } from "../../utils/trackers"
import { useNow } from "../../hooks/useNow"
import { Drawer } from "../../components/common/Drawer"
import { TrackerSelect } from "../../components/common/TrackerSelect"
import { CustomSelect } from "../../components/common/CustomSelect"
import { AnimatedHeight } from "../../components/common/AnimatedHeight"
import { FreeleechIcon } from "../../components/tracker/ProgressionIcons"
import { TrackerAvatar } from "../../components/ui/TrackerAvatar"
import { Button } from "../../components/ui/Button"
import { TrackerEventEditor } from "./TrackerEventEditor"
import { TrackerEventRow } from "./TrackerEventsSection"
import { editorTargetKey, type TrackerEventEditorTarget } from "./trackerEventsUi"

interface TrackerEventsDrawerProps {
    isOpen: boolean
    onClose: () => void
    // Every tracker's events.
    events: TrackerEvent[]
    trackers: Tracker[]
    // When set, each opening filters to this tracker, so a click on one
    // tracker's event shows that tracker's events.
    trackerSlug?: string
}

const KIND_OPTIONS: Array<{ value: TrackerEventKind | "all"; label: string }> = [
    { value: "all", label: "All kinds" },
    { value: "freeleech", label: TRACKER_EVENT_KIND_LABELS.freeleech },
    { value: "personal_freeleech", label: TRACKER_EVENT_KIND_LABELS.personal_freeleech },
]

const STATE_OPTIONS: Array<{ value: TrackerEventState | "all"; label: string }> = [
    { value: "all", label: "All states" },
    { value: "active", label: "Running" },
    { value: "scheduled", label: "Upcoming" },
    { value: "ended", label: "Ended" },
]

const GROUP_HEADINGS: Record<TrackerEventState, string> = {
    active: "Running",
    scheduled: "Upcoming",
    ended: "Ended",
}

// Every tracker's freeleech events, running first, then upcoming, then
// ended, filtered by tracker, kind and state. Each can be ended, edited or
// deleted in place, with the same editor as the tracker page. Adding stays on
// the tracker page.
export function TrackerEventsDrawer({ isOpen, onClose, events, trackers, trackerSlug }: TrackerEventsDrawerProps) {
    const now = useNow(30_000)
    // The tracker to show, by slug; empty for every tracker (never a valid slug).
    const [selectedTracker, setSelectedTracker] = useState("")
    const [selectedKind, setSelectedKind] = useState<TrackerEventKind | "all">("all")
    const [selectedState, setSelectedState] = useState<TrackerEventState | "all">("all")
    const [target, setTarget] = useState<TrackerEventEditorTarget | null>(null)

    // Applies trackerSlug as the drawer opens. Set during render rather than
    // in an effect, so the first frame already shows the filtered list.
    const [wasOpen, setWasOpen] = useState(isOpen)
    if (isOpen !== wasOpen) {
        setWasOpen(isOpen)
        if (isOpen) {
            setSelectedTracker(trackerSlug ?? "")
            setSelectedKind("all")
            setSelectedState("all")
            setTarget(null)
        }
    }

    const trackerMap = useMemo(() => new Map(trackers.map((t) => [t.slug, t])), [trackers])

    // An event being edited keeps the place it had when editing began, even
    // if it ends or is deleted meanwhile, as on the tracker page.
    const edited = target?.mode === "edit" ? target.event : null
    const listed = useMemo(
        () =>
            edited
                ? [...events.filter((e) => e.id !== edited.id), { ...(events.find((e) => e.id === edited.id) ?? edited), state: edited.state }]
                : events,
        [events, edited],
    )

    const filtered = listed.filter(
        (e) =>
            (selectedTracker === "" || e.tracker_slug === selectedTracker) &&
            (selectedKind === "all" || e.kind === selectedKind) &&
            (selectedState === "all" || e.state === selectedState),
    )
    const groups = groupTrackerEvents(filtered)
    const isFiltered = selectedTracker !== "" || selectedKind !== "all" || selectedState !== "all"

    const trackerLine = (event: TrackerEvent): ReactNode => {
        const tracker = trackerMap.get(event.tracker_slug)
        return (
            <div className="flex items-center gap-2 min-w-0">
                <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
                {tracker ? (
                    <Link
                        to={trackerPath(tracker)}
                        className="text-xs font-bold text-fg truncate hover:text-accent-fg transition-colors"
                        title={`Open ${tracker.name}`}
                    >
                        {tracker.name}
                    </Link>
                ) : (
                    <span className="text-xs font-bold text-fg truncate">{event.tracker_slug}</span>
                )}
                {tracker && trackerLabel(tracker) !== tracker.name && (
                    <span className="text-2xs font-medium text-fg-subtle shrink-0">{trackerLabel(tracker)}</span>
                )}
            </div>
        )
    }

    const item = (event: TrackerEvent) => (
        <AnimatedHeight key={event.id}>
            {target?.mode === "edit" && target.event.id === event.id ? (
                <div className="space-y-2">
                    {trackerLine(event)}
                    <TrackerEventEditor
                        key={editorTargetKey(target)}
                        trackerSlug={event.tracker_slug}
                        target={target}
                        latest={events.find((e) => e.id === event.id) ?? null}
                        onSwitch={setTarget}
                        onDone={() => setTarget(null)}
                    />
                </div>
            ) : (
                <TrackerEventRow
                    event={event}
                    now={now}
                    trackerSlug={event.tracker_slug}
                    onEdit={() => setTarget({ mode: "edit", event })}
                    leading={trackerLine(event)}
                />
            )}
        </AnimatedHeight>
    )

    return (
        <Drawer
            isOpen={isOpen}
            // While an event is being edited, closing cancels the edit first.
            onClose={target ? () => setTarget(null) : onClose}
            width="xl"
            title={
                <span className="flex items-center gap-2">
                    <span>Freeleech events</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-soft text-accent-fg border border-accent-line">
                        {events.length}
                    </span>
                </span>
            }
            description="Site and personal freeleech across your trackers"
            icon={<FreeleechIcon className="w-5 h-5" strokeWidth={2} />}
        >
            <div className="px-5 py-3 border-b border-line-subtle bg-surface flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <TrackerSelect
                        value={selectedTracker}
                        onChange={(v) => setSelectedTracker(String(v))}
                        items={trackers.map((t) => ({
                            value: t.slug,
                            name: t.name,
                            slug: t.slug,
                            label: t.definition?.abbr,
                            meta: events.filter((e) => e.tracker_slug === t.slug).length,
                        }))}
                        allOption={{ value: "", label: `All Trackers (${events.length})` }}
                        heading="Filter by tracker"
                        highlighted={selectedTracker !== ""}
                        className="min-w-44"
                    />
                    <CustomSelect<TrackerEventKind | "all">
                        value={selectedKind}
                        onChange={setSelectedKind}
                        heading="Filter by kind"
                        options={KIND_OPTIONS.map((opt) => ({
                            ...opt,
                            meta: opt.value === "all" ? events.length : events.filter((e) => e.kind === opt.value).length,
                        }))}
                        highlighted={selectedKind !== "all"}
                    />
                    <CustomSelect<TrackerEventState | "all">
                        value={selectedState}
                        onChange={setSelectedState}
                        heading="Filter by state"
                        options={STATE_OPTIONS.map((opt) => ({
                            ...opt,
                            meta: opt.value === "all" ? events.length : events.filter((e) => e.state === opt.value).length,
                        }))}
                        highlighted={selectedState !== "all"}
                    />
                </div>

                {isFiltered && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setSelectedTracker("")
                            setSelectedKind("all")
                            setSelectedState("all")
                        }}
                    >
                        Clear Filters
                    </Button>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {filtered.length === 0 ? (
                    <div className="text-center py-12 px-4 rounded-2xl border-2 border-dashed border-line">
                        <p className="text-sm font-semibold text-fg-muted">No freeleech events found</p>
                        <p className="text-xs text-fg-subtle mt-1">
                            {isFiltered
                                ? "Try clearing your filters to see more events."
                                : "Events appear here once a tracker reports freeleech, or when you add one on a tracker's page."}
                        </p>
                    </div>
                ) : (
                    (["active", "scheduled", "ended"] as const).map(
                        (state) =>
                            groups[state].length > 0 && (
                                <section key={state} className="space-y-2.5">
                                    <h3 className="text-2xs font-bold text-fg-subtle uppercase tracking-wider">
                                        {GROUP_HEADINGS[state]} ({groups[state].length})
                                    </h3>
                                    {groups[state].map(item)}
                                </section>
                            ),
                    )
                )}
            </div>
        </Drawer>
    )
}
