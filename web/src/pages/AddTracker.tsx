import { queries } from "../api/queries"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { useBack } from "../hooks/useBack"
import { addTracker, deleteTracker, getTracker, updateTracker } from "../api/tracker"
import { useQuery } from "@tanstack/react-query"
import { syncTrackerSources } from "../api/sources"
import { useTrackerSources } from "../hooks/useTrackerSources"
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
import { StepIndicator, type WizardStep } from "../components/wizard/StepIndicator"
import { WizardStepPanel } from "../components/wizard/WizardStepPanel"
import { WizardFooter } from "../components/wizard/WizardFooter"
import { useStepDirection } from "../hooks/useStepDirection"
import { SummaryStep } from "../ui/add-tracker/SummaryStep"
import type { AddTrackerStep } from "../ui/add-tracker/steps"
import { trackerPath } from "../utils/trackers"
import { Alert } from "../components/ui/Alert"
import { Card } from "../components/ui/Card"
import { PageHeader } from "../components/ui/PageHeader"
import { PageShell } from "../components/ui/PageShell"
import { IntegrationLogo } from "../components/ui/IntegrationLogo"
import { importTracker } from "../api/prowlarr"
import { importErrorMessage } from "../api/prowlarrImport"
import type { CredentialStatus } from "../types/prowlarr"
import { ImportIndexersDrawer } from "../ui/prowlarr/ImportIndexersDrawer"
import { parseIdList, pickFromIds, selectionFor, type ImportSelection } from "../ui/prowlarr/importGroups"
import { credentialStatusNote } from "../ui/add-tracker/credentialStatus"
import { ProwlarrImportMenu } from "../ui/add-tracker/ProwlarrImportMenu"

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

function openedFromWelcome(backTo: string): boolean {
    return backTo === "/welcome" || backTo.startsWith("/welcome?")
}

// Step-by-step setup for a new tracker. The tracker is created (inactive) when
// the details step is confirmed, so the later steps can save credentials,
// sources and integrations against it. Cancelling or leaving the page deletes
// it; Finish activates it.
//
// A tracker can also be imported from Prowlarr indexers, picked in a drawer or
// passed as ?prowlarr=36,37. That only fills in the details step; confirming it
// imports instead of creating, which also links the indexers and copies
// Prowlarr's key. Everything after that is the same as adding by hand.
export function AddTracker() {
    const navigate = useNavigate()
    const back = useBack()
    const { definitions } = useDefinitions()
    const { hasUserscript } = useUserscripts()

    const [step, setStep] = useState<AddTrackerStep>("details")
    const [details, setDetails] = useState<TrackerDetailsValue>(() => detailsForDefinition(undefined))
    const [tracker, setTracker] = useState<Tracker | null>(null)
    const [hasCredentials, setHasCredentials] = useState(false)
    const [syncOnFinish, setSyncOnFinish] = useState(true)
    // Installs use the user's userscript settings (defaults or per-tracker override).
    const userscript = useUserscriptInstall()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    // The Prowlarr indexers to import from, and how copying their key went.
    const [importSelection, setImportSelection] = useState<ImportSelection | null>(null)
    const [importOpen, setImportOpen] = useState(false)
    const [credentialStatus, setCredentialStatus] = useState<CredentialStatus | null>(null)

    // Refs rather than state so the unmount cleanup sees the latest values.
    const createdSlugRef = useRef<string | null>(null)
    const finishedRef = useRef(false)

    // Start from the first definition once they've loaded.
    // Each tracker type can only be added once, so ones you already have are left
    // out. The tracker this wizard created is exempt, so Back still shows its type.
    const { data: existingTrackers } = useQuery(queries.trackers.list())
    const excludedDefinitionSlugs = usedDefinitionSlugs(definitions, existingTrackers ?? [], tracker?.slug)
    const availableDefinitions = definitions
        .filter((d) => !excludedDefinitionSlugs.includes(d.slug))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))

    // ?definition=<slug> asks to start on that tracker (the welcome wizard's
    // tracker list links here this way). One that doesn't exist or is already
    // added can't be used, and the details step says so rather than quietly
    // starting on another.
    const [searchParams] = useSearchParams()
    const requestedSlug = searchParams.get("definition")
    const requestedDefinition = availableDefinitions.find((d) => d.slug === requestedSlug)
    const requestUnavailable = requestedSlug !== null && existingTrackers !== undefined && definitions.length > 0 && !requestedDefinition

    // Fills in the details from Prowlarr indexers. Nothing is created until Next.
    const applyImport = (selection: ImportSelection) => {
        const def = definitions.find((d) => d.slug === selection.slug)
        setImportSelection(selection)
        setProwlarrParamProblem(null)
        setDetails({ ...detailsForDefinition(def), name: selection.name, url: selection.url })
    }
    // Back to adding by hand, on the same tracker type with its usual address.
    const clearImport = () => {
        setImportSelection(null)
        setDetails(detailsForDefinition(definition))
    }

    // ?prowlarr=<ids> asks to start importing those indexers (the Prowlarr
    // integration card links here this way). Ones that can't be imported
    // together are reported, like an unavailable ?definition=.
    const prowlarrParam = searchParams.get("prowlarr")
    const [prowlarrParamDone, setProwlarrParamDone] = useState(prowlarrParam === null)
    const [prowlarrParamProblem, setProwlarrParamProblem] = useState<string | null>(null)
    const paramCandidates = useQuery({ ...queries.prowlarr.importCandidates(), enabled: !prowlarrParamDone })
    let appliedParam = false
    if (!prowlarrParamDone && existingTrackers && definitions.length > 0 && !paramCandidates.isLoading) {
        setProwlarrParamDone(true)
        const ids = parseIdList(prowlarrParam ?? "")
        const candidates = paramCandidates.data ?? []
        const pick = ids && pickFromIds(ids, candidates, existingTrackers)
        const selection = pick && selectionFor(pick, candidates, definitions)
        if (selection) {
            applyImport(selection)
            appliedParam = true
        } else {
            setProwlarrParamProblem(
                paramCandidates.error
                    ? importErrorMessage(paramCandidates.error)
                    : "The Prowlarr indexers you picked can't be imported together, or are already added. Pick again, or add a tracker below.",
            )
        }
    }

    // Start on the requested tracker, or else the first available, once both
    // lists have loaded (and any ?prowlarr= has been read).
    if (prowlarrParamDone && !appliedParam && !details.definitionSlug && existingTrackers && availableDefinitions.length > 0) {
        setDetails(detailsForDefinition(requestedDefinition ?? availableDefinitions[0]))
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
    const direction = useStepDirection(stepIndex)

    // Leaving the page any other way than Finish discards the half-made tracker.
    // Creation only happens on Next, so StrictMode's mount/unmount in dev is harmless.
    useEffect(() => {
        return () => {
            if (createdSlugRef.current !== null && !finishedRef.current) {
                deleteTracker(createdSlugRef.current).catch((err) => console.error("Failed to discard tracker", err))
            }
        }
    }, [])

    // Whether qui and Prowlarr are set up globally, for the integrations step.
    // A failed check leaves the integration showing, as if it were set up.
    // The details step also needs Prowlarr's, for its import button.
    const onIntegrations = step === "integrations"
    const canStillImport = step === "details" && tracker === null
    const { data: quiConfigured } = useQuery({ ...queries.qui.configured(), enabled: onIntegrations })
    const { data: prowlarrConfigured } = useQuery({ ...queries.prowlarr.configured(), enabled: onIntegrations || canStillImport })
    const integrations =
        quiConfigured === undefined || prowlarrConfigured === undefined
            ? null
            : { qui: quiConfigured, prowlarr: prowlarrConfigured }

    // Enabling or disabling a source clears these, so the switches reload on their own.
    const sourcesQuery = useTrackerSources(tracker?.slug ?? "")
    const sources = useMemo(() => sourcesQuery.data ?? [], [sourcesQuery.data])
    const refetchSources = sourcesQuery.refetch
    const refreshSources = useCallback(async () => {
        await refetchSources()
    }, [refetchSources])

    const goTo = (next: AddTrackerStep) => {
        setError(null)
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
            await updateTracker(tracker.slug, toUpdateInput(details, false))
            setTracker(await getTracker(tracker.slug))
        } else if (importSelection) {
            let imported
            try {
                imported = await importTracker({ tracker_slug: importSelection.slug, prowlarr_ids: importSelection.prowlarrIds })
            } catch (err) {
                setError(importErrorMessage(err))
                return false
            }
            const slug = imported.tracker.slug
            createdSlugRef.current = slug
            // Set before the update, so a failed update is retried as an update
            // rather than a second import.
            setTracker(imported.tracker)
            setCredentialStatus(imported.credential_status)
            if (imported.credential_status === "saved") setHasCredentials(true)
            // The import takes the definition's name and Prowlarr's URL; keep
            // what the user set here instead.
            await updateTracker(slug, toUpdateInput(details, false))
            setTracker(await getTracker(slug))
        } else {
            const created = await addTracker(toCreateInput(details, false))
            createdSlugRef.current = created.slug
            // Re-read so the tracker carries its definition for the later steps.
            setTracker(await getTracker(created.slug))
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
        const id = createdSlugRef.current
        // Cleared first so the unmount cleanup doesn't delete it a second time.
        createdSlugRef.current = null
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
            await updateTracker(tracker.slug, { is_active: true })
            // The server only syncs active trackers, so this has to come after.
            if (syncOnFinish) await syncTrackerSources(tracker.slug, sources)
            // Opened from the welcome wizard: go back to its list of trackers
            // to add the next one. Otherwise open the new tracker, replacing
            // the wizard so Back on it returns to wherever "Add Tracker" was
            // clicked.
            if (back && openedFromWelcome(back.to)) back.go()
            else navigate(trackerPath(tracker), { replace: true })
        } catch (err) {
            finishedRef.current = false
            setError(getApiErrorMessage(err, "Couldn't finish setting up the tracker."))
            setBusy(false)
        }
    }

    const sourceOf = (name: DataSource) => sources.find((s) => s.source === name) ?? null
    // Once the tracker exists the icon stays only to say it was imported.
    const showImportMenu =
        step === "details" && (importSelection !== null || (canStillImport && prowlarrConfigured === true && !allDefinitionsUsed))
    const credentialNote = credentialStatus ? credentialStatusNote(credentialStatus) : null
    const canSyncOnFinish = sources.some((s) => s.source !== "userscript")
    const text = STEP_TEXT[step]

    return (
        <PageShell>
            <div className="space-y-4">
                <PageHeader title="Add Tracker" subtitle="Leaving this page before finishing discards the tracker." />
                <StepIndicator steps={steps} current={step} onSelect={goTo} />
            </div>

            <Card className="p-5 space-y-4">
                <WizardStepPanel stepKey={step} direction={direction}>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <div className="flex items-center gap-1.5">
                                <h2 className="text-base font-bold text-fg">{text.title}</h2>
                                {step === "userscript" && (
                                    <button
                                        type="button"
                                        onClick={() => tracker && userscript.showHelp(tracker.slug, tracker.name)}
                                        aria-label="How to install the userscript"
                                        title="How to install the userscript"
                                        className="w-7 h-7 shrink-0 flex items-center justify-center rounded-full text-fg-subtle hover:text-accent-fg hover:bg-muted transition-colors cursor-pointer"
                                    >
                                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" aria-hidden>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z" />
                                    </svg>
                                    </button>
                                )}
                            </div>
                            <p className={HELP_CLASS}>{text.description}</p>
                        </div>
                        {showImportMenu && (
                            <ProwlarrImportMenu
                                selection={importSelection}
                                imported={tracker !== null}
                                onPick={() => setImportOpen(true)}
                                onClear={clearImport}
                                disabled={busy}
                            />
                        )}
                        {tracker && step === "api" && (
                            <SourceSwitch trackerSlug={tracker.slug} name="api" label="API sync" source={sourceOf("api")} onChanged={refreshSources} />
                        )}
                        {tracker && step === "userscript" && (
                            <SourceSwitch
                                trackerSlug={tracker.slug}
                                name="userscript"
                                label="Userscript sync"
                                source={sourceOf("userscript")}
                                onChanged={refreshSources}
                            />
                        )}
                    </div>

                    {error && <Alert tone="error">{error}</Alert>}

                    {step === "details" && requestUnavailable && !allDefinitionsUsed && (
                        <Alert tone="info">
                            The tracker you picked ({requestedSlug}) isn't available, as it's either already added or has no
                            definition. Choose another below.
                        </Alert>
                    )}

                    {step === "details" && prowlarrParamProblem && !importSelection && !tracker && (
                        <Alert tone="info" onDismiss={() => setProwlarrParamProblem(null)}>
                            {prowlarrParamProblem}
                        </Alert>
                    )}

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
                            // An import's type comes from the indexers picked.
                            lockDefinition={tracker !== null || importSelection !== null}
                            lockedHelp={
                                tracker === null && importSelection
                                    ? "Set by the Prowlarr indexers you picked. Clear the import to choose another tracker."
                                    : undefined
                            }
                            allowAutoJoinDate
                            showActive={false}
                            disabled={busy}
                        />
                    )}

                    {step === "api" && tracker && (
                        <div className="space-y-5">
                            <CredentialsForm
                                tracker={tracker}
                                // The user's own credentials replace whatever the import did.
                                onSaved={() => {
                                    setHasCredentials(true)
                                    setCredentialStatus(null)
                                }}
                                onSavedSecretChange={setHasCredentials}
                                apiKeyTag={
                                    credentialStatus === "saved" && (
                                        <span
                                            className="inline-flex items-center gap-1 text-2xs font-semibold text-fg-muted"
                                            title="Copied from Prowlarr and checked against the tracker"
                                        >
                                            <IntegrationLogo name="prowlarr" size="xs" className="w-3.5! h-3.5!" />
                                            From Prowlarr
                                        </span>
                                    )
                                }
                                apiKeyHelp={credentialNote}
                            />
                            {sourceOf("api") && !hasCredentials && (
                                <p className={`${HELP_CLASS} text-warning-strong`}>
                                    API sync is on, but no credentials are saved yet, so it won't be able to sign in.
                                </p>
                            )}
                        </div>
                    )}

                    {step === "userscript" && tracker && (
                        <div className="space-y-4">
                            <div className="rounded-xl border border-line p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <p className="text-xs text-fg-secondary">
                                    Needs a userscript manager such as Tampermonkey or Violentmonkey. Unsure? Use the{" "}
                                    <span className="font-semibold">?</span> above for step-by-step help.
                                </p>
                                <Button
                                    variant="primary"
                                    className="shrink-0"
                                    onClick={() => userscript.go(tracker.slug)}
                                    busy={userscript.busySlug === tracker.slug}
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
                                    trackerSlug={tracker.slug}
                                    trackerName={tracker.name}
                                    onSourceChange={refreshSources}
                                />
                            )}
                            {integrations?.prowlarr !== false && (
                                <TrackerProwlarrSection trackerSlug={tracker.slug} trackerName={tracker.name} trackerUrl={tracker.url} />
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
                                        trackerSlug={tracker.slug}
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
                                importedFromProwlarr={importSelection !== null}
                                includesApi={includesApi}
                                includesUserscript={includesUserscript}
                                onEdit={goTo}
                            />
                            {canSyncOnFinish && (
                                <label className="flex items-center gap-2 text-xs text-fg-secondary cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={syncOnFinish}
                                        onChange={(e) => setSyncOnFinish(e.target.checked)}
                                        className="w-3.5 h-3.5 rounded text-accent-fg border-line-emphasis focus:ring-focus cursor-pointer"
                                    />
                                    Sync now when finished, so the tracker page has data straight away
                                </label>
                            )}
                        </div>
                    )}
                </WizardStepPanel>
            </Card>

            <ImportIndexersDrawer
                isOpen={importOpen}
                onClose={() => setImportOpen(false)}
                initialPick={importSelection}
                onSelect={applyImport}
            />

            <WizardFooter
                start={
                    <Button onClick={handleCancel} disabled={busy}>
                        Cancel
                    </Button>
                }
            >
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
            </WizardFooter>
        </PageShell>
    )
}
