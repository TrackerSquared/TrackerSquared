import { useState } from "react"
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover"
import { useToast } from "../../context/ToastContext"
import { MenuPanel } from "../../components/common/MenuPanel"
import { RangePills } from "../../components/common/RangePills"
import { Button } from "../../components/ui/Button"
import { buttonClass } from "../../components/ui/buttonStyles"
import { ChevronDownIcon, PlusIcon } from "../../components/ui/icons"
import { createTrackerEvent, isConflictError } from "../../api/trackerEvents"
import { trackerEventsChanged } from "../../api/invalidation"
import { getApiErrorMessage } from "../../api/client"
import { findOverlapping } from "../../utils/trackerEvents"
import { TRACKER_EVENT_KIND_LABELS, TRACKER_EVENT_KIND_SHORT, type TrackerEvent, type TrackerEventKind } from "../../types/trackerEvents"
import { EVENT_LENGTH_PRESETS, wholeMinuteNow, type TrackerEventEditorTarget } from "./trackerEventsUi"

const PANEL_WIDTH = 400
const KIND_OPTIONS = (["freeleech", "personal_freeleech"] as const).map((kind) => ({
    value: kind,
    label: TRACKER_EVENT_KIND_SHORT[kind],
    title: TRACKER_EVENT_KIND_LABELS[kind],
}))

interface TrackerEventAddButtonProps {
    trackerSlug: string
    events: TrackerEvent[]
    onOpenEditor: (target: TrackerEventEditorTarget) => void
    disabled?: boolean
}

// "Add event", which opens the editor, with an arrow beside it for quick add:
// pick site or personal, then a length, and freeleech from now is added in one
// click (automations run). One that would overlap an event of its kind opens
// the editor instead, which offers to extend that event. "More options" opens
// the editor with the kind picked here.
export function TrackerEventAddButton({ trackerSlug, events, onOpenEditor, disabled = false }: TrackerEventAddButtonProps) {
    const toast = useToast()
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "right")
    const [busy, setBusy] = useState(false)
    const [kind, setKind] = useState<TrackerEventKind>("freeleech")

    async function quickAdd(ms: number, label: string) {
        close()
        const start = wholeMinuteNow()
        const end = new Date(start.getTime() + ms)
        if (findOverlapping(events, kind, start, end)) {
            onOpenEditor({ mode: "create", kind, times: { start, end } })
            return
        }
        setBusy(true)
        try {
            await createTrackerEvent(trackerSlug, { kind, starts_at: start, ends_at: end }, true)
            toast.success(`${TRACKER_EVENT_KIND_LABELS[kind]} added for ${label}`)
        } catch (err) {
            if (isConflictError(err)) {
                // It overlaps an event this list didn't know about yet: reload
                // it, and let the editor offer to extend that one.
                await trackerEventsChanged(trackerSlug)
                onOpenEditor({ mode: "create", kind, times: { start, end } })
                return
            }
            toast.error(getApiErrorMessage(err, "Failed to add the event."))
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <div className="inline-flex items-stretch">
                <button
                    type="button"
                    onClick={() => onOpenEditor({ mode: "create" })}
                    disabled={disabled || busy}
                    className={`${buttonClass("primary")} rounded-r-none!`}
                >
                    <PlusIcon />
                    Add event
                </button>
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={toggle}
                    disabled={disabled || busy}
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    aria-label="Quick add freeleech from now"
                    title="Quick add freeleech from now"
                    className={`${buttonClass("primary")} rounded-l-none! px-2! border-l-on-solid/25!`}
                >
                    <ChevronDownIcon className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} strokeWidth={2.5} />
                </button>
            </div>

            {position && (
                <MenuPanel position={position} panelRef={panelRef} onClose={close} width={PANEL_WIDTH} label="Quick add freeleech" role="dialog">
                    <div className="px-3 py-2 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <RangePills presets={KIND_OPTIONS} value={kind} onChange={setKind} />
                            <span className="text-xs text-fg-muted">from now for</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {EVENT_LENGTH_PRESETS.map((q) => (
                                <Button key={q.label} size="sm" onClick={() => void quickAdd(q.ms, q.label)}>
                                    {q.label}
                                </Button>
                            ))}
                        </div>
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-line-subtle">
                            <span className="text-2xs text-fg-muted">Adds straight away, and lets automations run.</span>
                            <button
                                type="button"
                                onClick={() => {
                                    close()
                                    onOpenEditor({ mode: "create", kind })
                                }}
                                className="shrink-0 text-xs font-semibold text-accent-fg hover:text-accent-strong cursor-pointer"
                            >
                                More options
                            </button>
                        </div>
                    </div>
                </MenuPanel>
            )}
        </>
    )
}
