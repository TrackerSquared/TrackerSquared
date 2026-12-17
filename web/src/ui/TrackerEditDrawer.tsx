import { useEffect, useRef, useState, type ReactNode } from "react"
import { Drawer } from "../components/common/Drawer"
import { deleteTracker } from "../api/tracker"
import type { CredentialTestResult, Tracker } from "../types/tracker"
import { ConfirmIconButton } from "../components/common/ConfirmIconButton"
import { StatusButton } from "../components/common/StatusButton"
import { StepWaitButton } from "../components/common/StepWaitButton"
import { TrackerDetailsSection, type TrackerDetailsSectionHandle } from "./tracker-settings/TrackerDetailsSection"
import { TrackerJoinSection, type TrackerJoinSectionHandle } from "./tracker-settings/TrackerJoinSection"
import { successMessage } from "./tracker-settings/credentialWarnings"
import { CredentialsForm, type CredentialsFormHandle } from "./tracker-settings/CredentialsForm"
import { TrackerSourcesSection, type TrackerSourcesSectionHandle } from "./tracker-settings/TrackerSourcesSection"
import type { TrackerEditTab } from "./tracker-settings/editTabs"
import { PencilIcon, TrashIcon } from "../components/ui/icons"

interface TrackerEditDrawerProps {
    // Null closes the drawer.
    tracker: Tracker | null
    // Section to scroll to when opening, e.g. from a "Manage sources" link.
    initialTab?: TrackerEditTab
    onClose: () => void
    // Called after anything saves, so the page behind can refresh.
    onSaved?: () => void
    // Called after the tracker is deleted and the drawer closed, e.g. to
    // leave the tracker's own page.
    onDeleted?: () => void
}

function DrawerSection({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
    return (
        <section id={id} className="py-6 first:pt-0 last:pb-0 scroll-mt-4">
            <div className="mb-4">
                <h3 className="text-sm font-bold text-fg">{title}</h3>
                {description && <p className="text-xs text-fg-muted mt-0.5">{description}</p>}
            </div>
            {children}
        </section>
    )
}

const PENCIL_ICON = (
    <PencilIcon className="w-5 h-5" />
)

const TRASH_ICON = (
    <TrashIcon className="w-4 h-4" strokeWidth={1.8} />
)

// Slide-over for editing a tracker, in the same style as the automation editor:
// one scrolling page of sections, with every action in the footer.
export function TrackerEditDrawer({ tracker, initialTab, onClose, onSaved, onDeleted }: TrackerEditDrawerProps) {
    const isOpen = tracker !== null
    const bodyRef = useRef<HTMLDivElement>(null)
    const detailsRef = useRef<TrackerDetailsSectionHandle>(null)
    const joinRef = useRef<TrackerJoinSectionHandle>(null)
    const credentialsRef = useRef<CredentialsFormHandle>(null)
    const sourcesRef = useRef<TrackerSourcesSectionHandle>(null)
    const [busy, setBusy] = useState<"save" | "test" | null>(null)
    // The last save and test, each shown on its own button as a tick or cross.
    const [saveResult, setSaveResult] = useState<{ ok: boolean; message?: string } | null>(null)
    const [testResult, setTestResult] = useState<CredentialTestResult | null>(null)
    // When the credentials form started talking to the tracker, for the wait button.
    const [credentialsRunningSince, setCredentialsRunningSince] = useState<number | null>(null)

    // Keep the last tracker so the exit animation still has something to show.
    const [cachedTracker, setCachedTracker] = useState<Tracker | null>(tracker)
    const [prevTracker, setPrevTracker] = useState<Tracker | null>(tracker)
    if (tracker !== prevTracker) {
        setPrevTracker(tracker)
        if (tracker) setCachedTracker(tracker)
    }
    const current = tracker ?? cachedTracker

    // Jump to the requested section once the drawer has slid in.
    useEffect(() => {
        if (!isOpen || !initialTab || initialTab === "details") return
        const timer = setTimeout(() => {
            bodyRef.current?.querySelector(`#edit-${initialTab}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
        }, 300)
        return () => clearTimeout(timer)
    }, [isOpen, initialTab])

    useEffect(() => {
        if (!testResult) return
        const timer = setTimeout(() => setTestResult(null), 4000)
        return () => clearTimeout(timer)
    }, [testResult])

    useEffect(() => {
        if (!saveResult) return
        const timer = setTimeout(() => setSaveResult(null), 4000)
        return () => clearTimeout(timer)
    }, [saveResult])

    // Saves the details, how the tracker was joined, source frequencies, then the
    // credentials if they were changed, stopping at the first that fails. Each
    // section shows its own error.
    const handleSave = async () => {
        if (busy) return
        setBusy("save")
        setSaveResult(null)
        try {
            const parts = [
                { name: "the details", save: detailsRef },
                { name: "how you joined", save: joinRef },
                { name: "the sources", save: sourcesRef },
                { name: "the credentials", save: credentialsRef },
            ] as const
            let failed: string | null = null
            let anySaved = false
            for (const part of parts) {
                if (!((await part.save.current?.save()) ?? true)) {
                    failed = part.name
                    break
                }
                anySaved = true
            }
            if (anySaved) onSaved?.()
            setSaveResult(failed ? { ok: false, message: `Couldn't save ${failed}; see the error above` } : { ok: true, message: "Saved" })
        } finally {
            setBusy(null)
        }
    }

    const handleTest = async () => {
        if (busy || !credentialsRef.current) return
        setBusy("test")
        setTestResult(null)
        try {
            setTestResult(await credentialsRef.current.test())
        } finally {
            setBusy(null)
        }
    }

    const handleDelete = async () => {
        if (!current) return
        await deleteTracker(current.slug)
        onClose()
        onDeleted?.()
    }

    return (
        <Drawer
            isOpen={isOpen && current !== null}
            onClose={onClose}
            title="Edit Tracker"
            description={current?.name}
            icon={PENCIL_ICON}
        >
            {current && (
                <>
                    {/* Body: sections remount per tracker so each form starts from saved values */}
                    <div ref={bodyRef} className="flex-1 overflow-y-auto px-6 py-6 overscroll-contain divide-y divide-line">
                        <DrawerSection id="edit-details" title="Details">
                            {/* Not disabled while saving: the brief dimming read as a flash, and the
                                footer's Save button already shows progress and blocks double saves. */}
                            <TrackerDetailsSection key={current.slug} ref={detailsRef} tracker={current} />
                        </DrawerSection>
                        <DrawerSection
                            id="edit-join"
                            title="How you joined"
                            description="Optional. Shown on the tracker's page and as your join path in Analytics → Timeline."
                        >
                            <TrackerJoinSection key={current.slug} ref={joinRef} tracker={current} />
                        </DrawerSection>
                        <DrawerSection id="edit-credentials" title="Credentials" description="Used by API sync to sign in to the tracker.">
                            <CredentialsForm
                                key={current.slug}
                                ref={credentialsRef}
                                tracker={current}
                                onSaved={() => onSaved?.()}
                                hideActions
                                onRunningSinceChange={setCredentialsRunningSince}
                            />
                        </DrawerSection>
                        <DrawerSection id="edit-sources" title="Sources" description="Where this tracker's data comes from.">
                            <TrackerSourcesSection key={current.slug} ref={sourcesRef} tracker={current} onSaved={() => onSaved?.()} />
                        </DrawerSection>
                    </div>

                    {/* Footer: every action for the drawer */}
                    <div className="px-6 py-4 border-t border-line bg-well flex items-center justify-between gap-3 shrink-0">
                        <ConfirmIconButton
                            icon={TRASH_ICON}
                            label="Delete tracker"
                            confirmLabel="Click to confirm deleting this tracker and all its history"
                            onConfirm={handleDelete}
                            disabled={busy !== null}
                        />
                        <div className="flex items-center gap-2.5">
                            <StepWaitButton steps={current.definition?.steps?.length ?? 0} runningSince={credentialsRunningSince} />
                            <StatusButton
                                label="Test Connection"
                                onClick={handleTest}
                                busy={busy === "test"}
                                result={
                                    testResult && {
                                        ok: testResult.ok,
                                        message: testResult.ok ? successMessage(testResult.warnings) : testResult.message,
                                    }
                                }
                                title="Check the credentials against the tracker without saving"
                            />
                            <StatusButton label="Save" variant="primary" onClick={handleSave} busy={busy === "save"} result={saveResult} />
                        </div>
                    </div>
                </>
            )}
        </Drawer>
    )
}
