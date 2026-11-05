import { useEffect, useRef, useState, type ReactNode } from "react"
import { Drawer } from "../components/common/Drawer"
import { deleteTracker } from "../api/tracker"
import type { CredentialTestResult, Tracker } from "../types/tracker"
import { ConfirmIconButton } from "../components/common/ConfirmIconButton"
import { StatusButton } from "../components/common/StatusButton"
import { TrackerDetailsSection, type TrackerDetailsSectionHandle } from "./tracker-settings/TrackerDetailsSection"
import { CredentialsForm, type CredentialsFormHandle } from "./tracker-settings/CredentialsForm"
import { TrackerSourcesSection } from "./tracker-settings/TrackerSourcesSection"
import type { TrackerEditTab } from "./tracker-settings/editTabs"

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
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
                {description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>}
            </div>
            {children}
        </section>
    )
}

const PENCIL_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
    </svg>
)

const TRASH_ICON = (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
    </svg>
)

// Slide-over for editing a tracker, in the same style as the automation editor:
// one scrolling page of sections, with every action in the footer.
export function TrackerEditDrawer({ tracker, initialTab, onClose, onSaved, onDeleted }: TrackerEditDrawerProps) {
    const isOpen = tracker !== null
    const bodyRef = useRef<HTMLDivElement>(null)
    const detailsRef = useRef<TrackerDetailsSectionHandle>(null)
    const credentialsRef = useRef<CredentialsFormHandle>(null)
    const [busy, setBusy] = useState<"save" | "test" | null>(null)
    // The last save and test, each shown on its own button as a tick or cross.
    const [saveResult, setSaveResult] = useState<{ ok: boolean; message?: string } | null>(null)
    const [testResult, setTestResult] = useState<CredentialTestResult | null>(null)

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

    // Saves the details, then the credentials if they were changed. Each
    // section shows its own error if its part fails.
    const handleSave = async () => {
        if (busy) return
        setBusy("save")
        setSaveResult(null)
        try {
            const detailsOk = (await detailsRef.current?.save()) ?? true
            const credentialsOk = detailsOk ? ((await credentialsRef.current?.save()) ?? true) : false
            if (detailsOk) onSaved?.()
            setSaveResult(
                detailsOk && credentialsOk
                    ? { ok: true, message: "Saved" }
                    : { ok: false, message: `Couldn't save the ${detailsOk ? "credentials" : "details"}; see the error above` },
            )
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
        await deleteTracker(current.id)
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
                    <div ref={bodyRef} className="flex-1 overflow-y-auto px-6 py-6 overscroll-contain divide-y divide-slate-200 dark:divide-slate-800">
                        <DrawerSection id="edit-details" title="Details">
                            {/* Not disabled while saving: the brief dimming read as a flash, and the
                                footer's Save button already shows progress and blocks double saves. */}
                            <TrackerDetailsSection key={current.id} ref={detailsRef} tracker={current} />
                        </DrawerSection>
                        <DrawerSection id="edit-credentials" title="Credentials" description="Used by API sync to sign in to the tracker.">
                            <CredentialsForm
                                key={current.id}
                                ref={credentialsRef}
                                tracker={current}
                                onSaved={() => onSaved?.()}
                                hideActions
                            />
                        </DrawerSection>
                        <DrawerSection id="edit-sources" title="Sources" description="Where this tracker's data comes from.">
                            <TrackerSourcesSection key={current.id} tracker={current} onSaved={() => onSaved?.()} />
                        </DrawerSection>
                    </div>

                    {/* Footer: every action for the drawer */}
                    <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between gap-3 shrink-0">
                        <ConfirmIconButton
                            icon={TRASH_ICON}
                            label="Delete tracker"
                            confirmLabel="Click to confirm deleting this tracker and all its history"
                            onConfirm={handleDelete}
                            disabled={busy !== null}
                        />
                        <div className="flex items-center gap-2.5">
                            <StatusButton
                                label="Test Connection"
                                onClick={handleTest}
                                busy={busy === "test"}
                                result={
                                    testResult && {
                                        ok: testResult.ok,
                                        message: testResult.ok ? "The tracker accepted these credentials" : testResult.message,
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
