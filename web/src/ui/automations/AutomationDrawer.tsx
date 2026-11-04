import type { Automation, CreateAutomationInput } from "../../types/automation"
import { AutomationEditor } from "./AutomationEditor"
import { Drawer } from "../../components/common/Drawer"
import { DRAWER_BODY_CLASS } from "../../components/common/drawerStyles"
import {
    createAutomation,
    updateAutomation,
    replaceAutomationTrackers,
} from "../../api/automation"

interface AutomationDrawerProps {
    isOpen: boolean
    onClose: () => void
    onSuccess?: (automation?: Automation) => void
    automation?: Automation | null
    defaultTrackerId?: number
    lockTrackerSelection?: boolean
}

const BOLT_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
)

// Create or edit an automation in a slide-over. The editor only mounts while
// open, so each opening starts from the saved automation (or a blank one).
export function AutomationDrawer({
    isOpen,
    onClose,
    onSuccess,
    automation,
    defaultTrackerId,
    lockTrackerSelection = false,
}: AutomationDrawerProps) {
    const handleSave = async (data: CreateAutomationInput) => {
        if (automation) {
            // Updating existing automation
            await updateAutomation(automation.id, {
                name: data.name,
                is_enabled: data.is_enabled,
                cooldown_seconds: data.cooldown_seconds,
                trigger: data.trigger,
                actions: data.actions,
            })
            // If trackers were provided and not locked, update links
            if (data.tracker_ids) {
                await replaceAutomationTrackers(automation.id, data.tracker_ids)
            }
            onSuccess?.()
            onClose()
        } else {
            // Creating new automation
            const created = await createAutomation(data)
            onSuccess?.(created)
            onClose()
        }
    }

    return (
        <Drawer
            isOpen={isOpen}
            onClose={onClose}
            title={automation ? "Edit Automation" : "Create Automation"}
            description={automation ? automation.name : "Configure triggers and tracker actions"}
            icon={BOLT_ICON}
        >
            {isOpen && (
                <div className={DRAWER_BODY_CLASS}>
                    <AutomationEditor
                        key={automation?.id ?? "new"}
                        automation={automation}
                        defaultTrackerId={defaultTrackerId}
                        lockTrackerSelection={lockTrackerSelection}
                        onSave={handleSave}
                        onCancel={onClose}
                    />
                </div>
            )}
        </Drawer>
    )
}
