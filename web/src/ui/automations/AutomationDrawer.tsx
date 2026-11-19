import { useEffect, useState } from "react"
import type { Automation, CreateAutomationInput } from "../../types/automation"
import { AutomationEditor } from "./AutomationEditor"
import { Drawer } from "../../components/common/Drawer"
import { ConfirmIconButton } from "../../components/common/ConfirmIconButton"
import { StatusButton } from "../../components/common/StatusButton"
import {
    createAutomation,
    updateAutomation,
    replaceAutomationTrackers,
    deleteAutomation,
    testAutomation,
} from "../../api/automation"
import { getApiErrorMessage } from "../../api/client"
import { useToast } from "../../context/ToastContext"
import { TrashIcon } from "../../components/ui/icons"

interface AutomationDrawerProps {
    isOpen: boolean
    onClose: () => void
    onSuccess?: (automation?: Automation) => void
    // Called after the automation is deleted and the drawer closed.
    onDeleted?: () => void
    automation?: Automation | null
    defaultTrackerSlug?: string
    lockTrackerSelection?: boolean
}

const BOLT_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
)

const TRASH_ICON = <TrashIcon className="w-4 h-4" strokeWidth={1.8} />

// Create or edit an automation in a slide-over, laid out like the tracker
// editor: delete at the bottom left, test and save at the bottom right. The
// editor only mounts while open, so each opening starts from the saved
// automation (or a blank one).
export function AutomationDrawer({
    isOpen,
    onClose,
    onSuccess,
    onDeleted,
    automation,
    defaultTrackerSlug,
    lockTrackerSelection = false,
}: AutomationDrawerProps) {
    const toast = useToast()
    const [isTesting, setIsTesting] = useState(false)
    // The last test run, shown on its button as a tick or cross.
    const [testResult, setTestResult] = useState<{ ok: boolean; message?: string } | null>(null)

    useEffect(() => {
        if (!testResult) return
        const timer = setTimeout(() => setTestResult(null), 4000)
        return () => clearTimeout(timer)
    }, [testResult])

    const handleSave = async (data: CreateAutomationInput) => {
        if (automation) {
            await updateAutomation(automation.id, {
                name: data.name,
                is_enabled: data.is_enabled,
                cooldown_seconds: data.cooldown_seconds,
                trigger: data.trigger,
                actions: data.actions,
            })
            if (data.tracker_slugs) {
                await replaceAutomationTrackers(automation.id, data.tracker_slugs)
            }
            onSuccess?.()
            onClose()
        } else {
            const created = await createAutomation(data)
            onSuccess?.(created)
            onClose()
        }
    }

    // Runs the saved actions straight away, on this drawer's tracker when it
    // has one. Unsaved edits aren't included.
    const handleTest = async () => {
        if (!automation || isTesting) return
        setIsTesting(true)
        setTestResult(null)
        try {
            await testAutomation(automation.id, defaultTrackerSlug)
            setTestResult({ ok: true, message: `Dispatched "${automation.name}"` })
        } catch (err) {
            setTestResult({ ok: false, message: `Test run failed: ${getApiErrorMessage(err)}` })
        } finally {
            setIsTesting(false)
        }
    }

    const handleDelete = async () => {
        if (!automation) return
        try {
            await deleteAutomation(automation.id)
        } catch (err) {
            toast.error(`Couldn't delete "${automation.name}": ${getApiErrorMessage(err)}`)
            return
        }
        onClose()
        onDeleted?.()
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
                <AutomationEditor
                    key={automation?.id ?? "new"}
                    automation={automation}
                    defaultTrackerSlug={defaultTrackerSlug}
                    lockTrackerSelection={lockTrackerSelection}
                    onSave={handleSave}
                    footerStart={
                        automation && (
                            <ConfirmIconButton
                                icon={TRASH_ICON}
                                label="Delete automation"
                                confirmLabel="Click to confirm deleting this automation"
                                onConfirm={handleDelete}
                            />
                        )
                    }
                    footerActions={
                        automation && (
                            <StatusButton
                                label="Test Run"
                                onClick={handleTest}
                                busy={isTesting}
                                result={testResult}
                                title="Run the saved actions now, without checking the conditions. Unsaved changes aren't included."
                            />
                        )
                    }
                />
            )}
        </Drawer>
    )
}
