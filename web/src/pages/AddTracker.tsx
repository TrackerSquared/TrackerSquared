import { queryKeys } from "../api/queryKeys"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useBack } from "../hooks/useBack"
import { AnimatePresence, motion } from "motion/react"
import { addTracker, deleteTracker, getTracker, getTrackers, updateTracker } from "../api/tracker"
import { useQuery } from "../hooks/useQuery"
import { syncTrackerSources } from "../api/sources"
import { useTrackerSources } from "../hooks/useTrackerSources"
import { getQuiCredentials } from "../api/qui"
import { getProwlarrCredentials } from "../api/prowlarr"
import { getApiErrorMessage } from "../api/client"
import { useUserscriptInstall } from "../hooks/useUserscriptInstall"
import { supportsApiSync } from "../utils/definitions"
import { useDefinitions } from "../hooks/useDefinitions"
import { useUserscripts } from "../hooks/useUserscripts"
import type { DataSource, Tracker } from "../types/tracker"
import { TrackerDetailsFields } from "../ui/tracker-settings/TrackerDetailsFields"
import { CredentialsForm } from "../ui/tracker-settings/CredentialsForm"
import { SourceToggle } from "../ui/tracker-settings/SourceToggle"
import { SourceSwitch } from "../ui/tracker-settings/SourceSwitch"
import { AnimatedHeight } from "../components/common/AnimatedHeight"
import {
    detailsForDefinition,
    toCreateInput,
    toUpdateInput,
    usedDefinitionSlugs,
    validateDetails,
    type TrackerDetailsValue,
} from "../ui/tracker-settings/trackerDetails"
import { HELP_CLASS } from "../components/ui/formStyles"
import { Button } from "../components/ui/Button"
import { TrackerQuiSection } from "../ui/qui/TrackerQuiSection"
import { TrackerProwlarrSection } from "../ui/prowlarr/TrackerProwlarrSection"
import { UserscriptDrawer } from "../ui/UserscriptDrawer"
import { StepIndicator, type WizardStep } from "../ui/add-tracker/StepIndicator"
import { SummaryStep } from "../ui/add-tracker/SummaryStep"
import type { AddTrackerStep } from "../ui/add-tracker/steps"
import { trackerPath } from "../utils/trackers"
import { Alert } from "../components/ui/Alert"
import { Card } from "../components/ui/Card"
import { PageHeader } from "../components/ui/PageHeader"
import { PageShell } from "../components/ui/PageShell"

const STEP_TEXT: Record<AddTrackerStep, { label: string; title: string; description: string }> = {
    details: {
        label: "Details",
        title: "Tracker details",
        description: "Pick the tracker and check its name and address.",
    },
    api: {
        label: "API",
        title: "API sync",
        description: "Let the server sign in to the tracker and read your stats on a schedule.",
    },
    userscript: {
        label: "Userscript",
        title: "Userscript",
        description: "Install the browser userscript so stats are sent while you browse the tracker.",
    },
    integrations: {
        label: "Integrations",
        title: "Integrations",
        description: "Optionally link qui and Prowlarr. You can skip this and set them up later.",
    },
    sources: {
        label: "Sources",
        title: "Sources",
        description: "Choose how often each source collects data. You can also turn any of them on or off here.",
    },
    summary: {
        label: "Summary",
        title: "Review",
        description: "Check everything before finishing.",
    },
}

// Each step slides in from the side it's travelling towards: forward from the
// right, back from the left. `dir` is +1 forward, -1 back.
const STEP_VARIANTS = {
    enter: (dir: number) => ({ opacity: 0, x: dir * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: dir * -24 }),
}

// Step-by-step setup for a new tracker. The tracker is created (inactive) when
// the details step is confirmed, so the later steps can save credentials,
// sources and integrations against it. Cancelling or leaving the page deletes
// it; Finish activates it.
export function AddTracker() {
    const navigate = useNavigate()
    const back = useBack()
    const { definitions } = useDefinitions()
    const { hasUserscript } = useUserscripts()

    const [step, setStep] = useState<AddTrackerStep>("details")
    const [direction, setDirection] = useState(1)
    const [details, setDetails] = useState<TrackerDetailsValue>(() => detailsForDefinition(undefined))
    const [tracker, setTracker] = useState<Tracker | null>(null)
    const [hasCredentials, setHasCredentials] = useState(false)
    const [syncOnFinish, setSyncOnFinish] = useState(true)
    // Installs use the user's userscript settings (defaults or per-tracker override).
    const userscript = useUserscriptInstall()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // Refs rather than state so the unmount cleanup sees the latest values.
    const createdIdRef = useRef<number | null>(null)
    const finishedRef = useRef(false)

    // Start from the first definition once they've loaded.
    // Each tracker type can only be added once, so ones you already have are left
    // out. The tracker this wizard created is exempt, so Back still shows its type.
    const { data: existingTrackers } = useQuery(queryKeys.trackers.list(), () => getTrackers())
    const excludedDefinitionSlugs = usedDefinitionSlugs(definitions, existingTrackers ?? [], tracker?.id)
    const availableDefinitions = definitions
        .filter((d) => !excludedDefinitionSlugs.includes(d.slug))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))

    // Start on the first available tracker once both lists have loaded.
    if (!details.definitionSlug && existingTrackers && availableDefinitions.length > 0) {
        setDetails(detailsForDefinition(availableDefinitions[0]))
    }
    const allDefinitionsUsed = existingTrackers !== undefined && definitions.length > 0 && availableDefinitions.length === 0 && !tracker

    const definition = definitions.find((d) => d.slug === details.definitionSlug)
    const includesApi = supportsApiSync(definition)
    const includesUserscript = hasUserscript(details.definitionSlug)

    const steps = useMemo<WizardStep<AddTrackerStep>[]>(() => {
        const ids: AddTrackerStep[] = ["details"]
        if (includesApi) ids.push("api")
        if (includesUserscript) ids.push("userscript")
        ids.push("integrations", "sources", "summary")
        return ids.map((id) => ({ id, label: STEP_TEXT[id].label }))
    }, [includesApi, includesUserscript])
    const stepIndex = steps.findIndex((s) => s.id === step)

    // Leaving the page any other way than Finish discards the half-made tracker.
    // Creation only happens on Next, so StrictMode's mount/unmount in dev is harmless.
    useEffect(() => {
        return () => {
            if (createdIdRef.current !== null && !finishedRef.current) {
                deleteTracker(createdIdRef.current).catch((err) => console.error("Failed to discard tracker", err))
            }
        }
    }, [])

    // Whether qui and Prowlarr are set up globally, for the integrations step.
    // A failed check leaves the integration showing, as if it were set up.
    const onIntegrations = step === "integrations"
    const { data: quiConfigured } = useQuery<boolean>(
        queryKeys.qui.configured(),
        () => getQuiCredentials().then((c) => Boolean(c?.url), () => true),
        { enabled: onIntegrations }
    )
    const { data: prowlarrConfigured } = useQuery<boolean>(
        queryKeys.prowlarr.configured(),
        () => getProwlarrCredentials().then((c) => Boolean(c?.url), () => true),
        { enabled: onIntegrations }
    )
    const integrations =
        quiConfigured === undefined || prowlarrConfigured === undefined
            ? null
            : { qui: quiConfigured, prowlarr: prowlarrConfigured }

    // Enabling or disabling a source clears these, so the switches reload on their own.
    const sourcesQuery = useTrackerSources(tracker?.id ?? NaN)
    const sources = useMemo(() => sourcesQuery.data ?? [], [sourcesQuery.data])
    const refetchSources = sourcesQuery.refetch
    const refreshSources = useCallback(async () => {
        await refetchSources()
    }, [refetchSources])

    const goTo = (next: AddTrackerStep) => {
        setError(null)
        setDirection(steps.findIndex((s) => s.id === next) >= stepIndex ? 1 : -1)
        setStep(next)
        window.scrollTo({ top: 0 })
    }

    // Details: create the tracker the first time, update it on later passes.
    const saveDetails = async (): Promise<boolean> => {
        const invalid = validateDetails(details)
        if (invalid) {
            setError(invalid)
            return false
        }
        if (tracker) {
            await updateTracker(tracker.id, toUpdateInput(details, false))
            setTracker(await getTracker(tracker.id))
        } else {
            const created = await addTracker(toCreateInput(details, false))
            createdIdRef.current = created.id
            // Re-read so the tracker carries its definition for the later steps.
            setTracker(await getTracker(created.id))
        }
        return true
    }

    const handleNext = async () => {
        setError(null)
        setBusy(true)
        try {
            if (step === "details" && !(await saveDetails())) return
            goTo(steps[stepIndex + 1].id)
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't save the tracker."))
        } finally {
            setBusy(false)
        }
    }

    const handleCancel = async () => {
        const id = createdIdRef.current
        // Cleared first so the unmount cleanup doesn't delete it a second time.
        createdIdRef.current = null
        if (id !== null) {
            setBusy(true)
            await deleteTracker(id).catch((err) => console.error("Failed to discard tracker", err))
        }
        // Back to wherever "Add Tracker" was clicked, or Trackers if opened directly.
        back?.go()
    }

    const handleFinish = async () => {
        if (!tracker) return
        setError(null)
        setBusy(true)
        finishedRef.current = true
        try {
            // The tracker stays inactive during setup; finishing always enables it.
            await updateTracker(tracker.id, { is_active: true })
            // The server only syncs active trackers, so this has to come after.
            if (syncOnFinish) await syncTrackerSources(tracker.id, sources)
            // Replaces the wizard, so Back on the new tracker returns to
            // wherever "Add Tracker" was clicked.
            navigate(trackerPath(tracker), { replace: true })
        } catch (err) {
            finishedRef.current = false
            setError(getApiErrorMessage(err, "Couldn't finish setting up the tracker."))
            setBusy(false)
        }
    }

    const sourceOf = (name: DataSource) => sources.find((s) => s.source === name) ?? null
    const canSyncOnFinish = sources.some((s) => s.source !== "userscript")
    const text = STEP_TEXT[step]

    return (
        <PageShell>
            <div className="space-y-4">
                <PageHeader title="Add Tracker" subtitle="Leaving this page before finishing discards the tracker." />
                <StepIndicator steps={steps} current={step} onSelect={goTo} />
            </div>

            <Card className="p-5 space-y-4">
                {/* Grows or shrinks to each step's height instead of jumping */}
                <AnimatedHeight>
                    <AnimatePresence mode="wait" initial={false} custom={direction}>
                        <motion.div
                            key={step}
                            custom={direction}
                            variants={STEP_VARIANTS}
                            initial="enter"
                            animate="center"
                            exit="exit"
                            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                            className="space-y-4"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <div className="flex items-center gap-1.5">
                                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{text.title}</h2>
                                        {step === "userscript" && (
                                            <button
                                                type="button"
                                                onClick={() => tracker && userscript.showHelp(tracker.slug, tracker.name)}
                                                aria-label="How to install the userscript"
                                                title="How to install the userscript"
                                                className="w-7 h-7 shrink-0 flex items-center justify-center rounded-full text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                            >
                                                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" aria-hidden>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z" />
                                            </svg>
                                            </button>
                                        )}
                                    </div>
                                    <p className={HELP_CLASS}>{text.description}</p>
                                </div>
                                {tracker && step === "api" && (
                                    <SourceSwitch trackerId={tracker.id} name="api" label="API sync" source={sourceOf("api")} onChanged={refreshSources} />
                                )}
                                {tracker && step === "userscript" && (
                                    <SourceSwitch
                                        trackerId={tracker.id}
                                        name="userscript"
                                        label="Userscript sync"
                                        source={sourceOf("userscript")}
                                        onChanged={refreshSources}
                                    />
                                )}
                            </div>

                            {error && <Alert tone="error">{error}</Alert>}

                            {step === "details" && allDefinitionsUsed && (
                                <Alert tone="info">
                                    Every supported tracker has already been added. To track another site, add a
                                    definition for it in Settings → Definitions.
                                </Alert>
                            )}

                            {step === "details" && !allDefinitionsUsed && (
                                <TrackerDetailsFields
                                    value={details}
                                    onChange={setDetails}
                                    definitions={definitions}
                                    excludeDefinitionSlugs={excludedDefinitionSlugs}
                                    // Created on the first Next; after that its type is fixed.
                                    lockDefinition={tracker !== null}
                                    allowAutoJoinDate
                                    showActive={false}
                                    disabled={busy}
                                />
                            )}

                            {step === "api" && tracker && (
                                <div className="space-y-5">
                                    <CredentialsForm tracker={tracker} onSaved={() => setHasCredentials(true)} onSavedSecretChange={setHasCredentials} />
                                    {sourceOf("api") && !hasCredentials && (
                                        <p className={`${HELP_CLASS} text-amber-700 dark:text-amber-300`}>
                                            API sync is on, but no credentials are saved yet, so it won't be able to sign in.
                                        </p>
                                    )}
                                </div>
                            )}

                            {step === "userscript" && tracker && (
                                <div className="space-y-4">
                                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <p className="text-xs text-slate-600 dark:text-slate-300">
                                            Needs a userscript manager such as Tampermonkey or Violentmonkey. Unsure? Use the{" "}
                                            <span className="font-semibold">?</span> above for step-by-step help.
                                        </p>
                                        <Button
                                            variant="primary"
                                            className="shrink-0"
                                            onClick={() => window.location.assign(userscript.installUrl(tracker.slug))}
                                        >
                                            Install userscript
                                        </Button>
                                    </div>
                                    <UserscriptDrawer {...userscript.drawerProps} />
                                </div>
                            )}

                            {step === "integrations" && tracker && (
                                <div className="space-y-5">
                                    {integrations && !integrations.qui && !integrations.prowlarr && (
                                        <Alert tone="info">
                                            Neither qui nor Prowlarr is connected yet. Connect them in{" "}
                                            <Link to="/settings?tab=integrations" className="font-semibold underline">
                                                Settings → Integrations
                                            </Link>{" "}
                                            and link this tracker later, or skip this step.
                                        </Alert>
                                    )}
                                    {integrations?.qui !== false && (
                                        <TrackerQuiSection
                                            trackerId={tracker.id}
                                            trackerName={tracker.name}
                                            trackerUrl={tracker.url}
                                            onSourceChange={refreshSources}
                                        />
                                    )}
                                    {integrations?.prowlarr !== false && (
                                        <TrackerProwlarrSection trackerId={tracker.id} trackerName={tracker.name} trackerUrl={tracker.url} />
                                    )}
                                </div>
                            )}

                            {step === "sources" && tracker && (
                                <div className="space-y-3">
                                    {(["api", "qui", "userscript"] as const)
                                        .filter((name) => (name === "api" ? includesApi : name === "userscript" ? includesUserscript : true))
                                        .map((name) => (
                                            <SourceToggle
                                                key={name}
                                                trackerId={tracker.id}
                                                name={name}
                                                source={sourceOf(name)}
                                                onChanged={refreshSources}
                                                canSyncNow={false}
                                            />
                                        ))}
                                </div>
                            )}

                            {step === "summary" && tracker && (
                                <div className="space-y-4">
                                    <SummaryStep
                                        tracker={tracker}
                                        details={details}
                                        definition={definition}
                                        sources={sources}
                                        hasCredentials={hasCredentials}
                                        includesApi={includesApi}
                                        includesUserscript={includesUserscript}
                                        onEdit={goTo}
                                    />
                                    {canSyncOnFinish && (
                                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={syncOnFinish}
                                                onChange={(e) => setSyncOnFinish(e.target.checked)}
                                                className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer"
                                            />
                                            Sync now when finished, so the tracker page has data straight away
                                        </label>
                                    )}
                                </div>
                            )}
                        </motion.div>
                    </AnimatePresence>
                </AnimatedHeight>
            </Card>

            {/* Footer: stays in view on long steps */}
            <div className="sticky bottom-0 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <Button onClick={handleCancel} disabled={busy}>
                    Cancel
                </Button>
                <div className="flex items-center gap-2">
                    {stepIndex > 0 && (
                        <Button onClick={() => goTo(steps[stepIndex - 1].id)} disabled={busy}>
                            Back
                        </Button>
                    )}
                    {step === "summary" ? (
                        <Button variant="primary" onClick={handleFinish} disabled={busy}>
                            {busy ? "Finishing..." : "Finish"}
                        </Button>
                    ) : (
                        <Button variant="primary" onClick={handleNext} disabled={busy || (step === "details" && !definition)}>
                            {busy ? "Saving..." : step === "sources" ? "Next: Review" : "Next"}
                        </Button>
                    )}
                </div>
            </div>
        </PageShell>
    )
}
