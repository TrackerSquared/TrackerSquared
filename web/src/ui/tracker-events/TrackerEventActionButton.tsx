import { useState } from "react"
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover"
import { useToast } from "../../context/ToastContext"
import { MenuPanel } from "../../components/common/MenuPanel"
import { Switch } from "../../components/common/Switch"
import { Button } from "../../components/ui/Button"
import { buttonClass, iconButtonClass } from "../../components/ui/buttonStyles"
import { TrashIcon } from "../../components/ui/icons"
import { deleteTrackerEvent, updateTrackerEvent } from "../../api/trackerEvents"
import { getApiErrorMessage } from "../../api/client"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent } from "../../types/trackerEvents"
import { wholeSecondNow } from "./trackerEventsUi"

const PANEL_WIDTH = 260

interface TrackerEventActionButtonProps {
    trackerSlug: string
    event: TrackerEvent
    // "end" moves a running event's end to now; "delete" removes it (for a
    // scheduled event, cancels it).
    type: "end" | "delete"
}

// End now or delete, confirmed in a small panel under the button, which also
// asks whether automations should react.
export function TrackerEventActionButton({ trackerSlug, event, type }: TrackerEventActionButtonProps) {
    const toast = useToast()
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "right")
    const [busy, setBusy] = useState(false)
    const [triggerEvents, setTriggerEvents] = useState(true)

    const label = TRACKER_EVENT_KIND_LABELS[event.kind]
    const isEnd = type === "end"
    const isCancel = type === "delete" && event.state === "scheduled"
    const verb = isEnd ? "End" : isCancel ? "Cancel" : "Delete"

    async function confirm() {
        setBusy(true)
        try {
            if (isEnd) {
                // Ending is an edit that moves the end to now. An event still
                // marked running after its end time keeps that end, so ending
                // it never makes it last longer.
                const now = wholeSecondNow()
                const endsAt = event.ends_at.getTime() < now.getTime() ? event.ends_at : now
                await updateTrackerEvent(trackerSlug, event.id, { kind: event.kind, starts_at: event.starts_at, ends_at: endsAt }, triggerEvents)
                toast.success(`${label} ended`)
            } else {
                await deleteTrackerEvent(trackerSlug, event.id, triggerEvents)
                toast.success(isCancel ? `${label} cancelled` : `${label} deleted`)
            }
            close()
        } catch (err) {
            toast.error(getApiErrorMessage(err, isEnd ? "Failed to end the event." : "Failed to delete the event."))
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            {isEnd ? (
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => {
                        if (!isOpen) setTriggerEvents(true)
                        toggle()
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    className={buttonClass("secondary", "sm")}
                >
                    End now
                </button>
            ) : (
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => {
                        if (!isOpen) setTriggerEvents(true)
                        toggle()
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    aria-label={`${verb} ${label.toLowerCase()}`}
                    title={`${verb} ${label.toLowerCase()}`}
                    className={iconButtonClass("ghost", "sm")}
                >
                    <TrashIcon />
                </button>
            )}

            {position && (
                <MenuPanel position={position} panelRef={panelRef} onClose={close} width={PANEL_WIDTH} label={`${verb} ${label.toLowerCase()}`} role="dialog">
                    <div className="px-3 py-2 space-y-3">
                        <p className="text-xs text-fg-secondary">
                            {isEnd
                                ? `End the ${label.toLowerCase()} now?`
                                : isCancel
                                  ? `Cancel this ${label.toLowerCase()}? It hasn't started yet.`
                                  : `Delete this ${label.toLowerCase()} from the history?`}
                        </p>
                        <Switch checked={triggerEvents} onChange={setTriggerEvents} label="Run automations" size="sm" disabled={busy} />
                        <div className="flex justify-end gap-2">
                            <Button size="sm" variant="ghost" onClick={close} disabled={busy}>
                                Keep
                            </Button>
                            <Button size="sm" variant={isEnd ? "primary" : "danger"} busy={busy} onClick={() => void confirm()}>
                                {isEnd ? "End now" : isCancel ? "Cancel event" : "Delete"}
                            </Button>
                        </div>
                    </div>
                </MenuPanel>
            )}
        </>
    )
}
