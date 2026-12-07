import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../../api/queries"
import { importErrorMessage } from "../../api/prowlarrImport"
import { useDefinitions } from "../../hooks/useDefinitions"
import { Drawer } from "../../components/common/Drawer"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { Alert } from "../../components/ui/Alert"
import { Button } from "../../components/ui/Button"
import { StatusChip } from "../../components/ui/StatusChip"
import { trackerPath } from "../../utils/trackers"
import {
    groupCandidates,
    groupPickState,
    selectionFor,
    toggleCandidate,
    toggleGroup,
    type CandidateGroup,
    type ImportPick,
    type ImportSelection,
} from "./importGroups"
import {
    IndexerListBody,
    IndexerListEmpty,
    IndexerListLoading,
    IndexerPickerFooter,
    IndexerRow,
    IndexerSearchInput,
    IndexerToolbar,
} from "./IndexerPicker"

interface ImportIndexersDrawerProps {
    isOpen: boolean
    onClose: () => void
    // What to start with ticked, such as the wizard's current pick on "Change".
    initialPick?: ImportPick | null
    // Called with the chosen tracker and indexers. Nothing is created here: the
    // add-tracker wizard imports when its details step is confirmed.
    onSelect: (selection: ImportSelection) => void
}

// Pick one tracker's indexers from Prowlarr to import. Indexers are grouped by
// the tracker they match; trackers already added and indexers with no
// definition are shown but can't be picked. The content only mounts while
// open, so it starts fresh and refetches Prowlarr's list each time.
export function ImportIndexersDrawer(props: ImportIndexersDrawerProps) {
    return (
        <Drawer
            isOpen={props.isOpen}
            onClose={props.onClose}
            width="lg"
            title="Import from Prowlarr"
            description="Pick the indexers for one tracker."
            icon={<IntegrationLogo name="prowlarr" size="md" />}
            iconTile={false}
        >
            {props.isOpen && <ImportIndexersContent {...props} />}
        </Drawer>
    )
}

function ImportIndexersContent({ onClose, initialPick = null, onSelect }: ImportIndexersDrawerProps) {
    const candidatesQuery = useQuery({ ...queries.prowlarr.importCandidates(), refetchOnMount: "always" })
    const trackersQuery = useQuery(queries.trackers.list())
    const trackers = trackersQuery.data
    const { definitions } = useDefinitions()
    const [search, setSearch] = useState("")
    const [pick, setPick] = useState<ImportPick | null>(initialPick)
    const [error, setError] = useState<string | null>(null)

    const candidates = useMemo(() => candidatesQuery.data ?? [], [candidatesQuery.data])
    const allGroups = useMemo(() => groupCandidates(candidates, definitions, trackers ?? []), [candidates, definitions, trackers])
    const groups = useMemo(
        () => (search.trim() ? groupCandidates(candidates, definitions, trackers ?? [], search) : allGroups),
        [allGroups, candidates, definitions, trackers, search],
    )
    const nothingToImport = allGroups.length > 0 && !allGroups.some((g) => g.state === "importable")
    // Waits for the trackers list too, so nothing is offered that's already added.
    const isLoading = candidatesQuery.isLoading || trackersQuery.isLoading
    const pickedName = pick ? (allGroups.find((g) => g.slug === pick.slug)?.name ?? pick.slug) : null

    const handleImport = () => {
        if (!pick) return
        const selection = selectionFor(pick, candidates, definitions)
        if (!selection) {
            setError("Those indexers are no longer in Prowlarr. Pick again.")
            setPick(null)
            return
        }
        onSelect(selection)
        onClose()
    }

    return (
        <>
            <IndexerToolbar>
                <IndexerSearchInput value={search} onChange={setSearch} />
            </IndexerToolbar>

            <IndexerListBody>
                {candidatesQuery.error && <Alert tone="error">{importErrorMessage(candidatesQuery.error)}</Alert>}
                {error && <Alert tone="error">{error}</Alert>}
                {!isLoading && nothingToImport && (
                    <Alert tone="info">Every indexer in Prowlarr is either already added or has no matching definition.</Alert>
                )}

                {isLoading ? (
                    <IndexerListLoading />
                ) : candidatesQuery.error ? null : groups.length === 0 ? (
                    <IndexerListEmpty>{search ? "No indexers match your search filter." : "No indexers found in Prowlarr."}</IndexerListEmpty>
                ) : (
                    <div className="space-y-5">
                        {groups.map((group) => (
                            <CandidateGroupSection
                                key={group.slug ?? ""}
                                group={group}
                                fullGroup={allGroups.find((g) => g.slug === group.slug) ?? group}
                                pick={pick}
                                onPick={(next) => {
                                    setError(null)
                                    setPick(next)
                                }}
                            />
                        ))}
                    </div>
                )}
            </IndexerListBody>

            <IndexerPickerFooter
                summary={
                    pick && pickedName
                        ? `${pickedName} · ${pick.prowlarrIds.length} ${pick.prowlarrIds.length === 1 ? "indexer" : "indexers"}`
                        : "Nothing picked yet"
                }
            >
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="primary" onClick={handleImport} disabled={!pick || isLoading}>
                    {pickedName ? `Import ${pickedName}` : "Import"}
                </Button>
            </IndexerPickerFooter>
        </>
    )
}

function CandidateGroupSection({
    group,
    fullGroup,
    pick,
    onPick,
}: {
    // The group as the search left it, and in full. The header's checkbox
    // stands for every indexer of the tracker, including ones the search hides,
    // so unticking it can't leave hidden picks behind.
    group: CandidateGroup
    fullGroup: CandidateGroup
    pick: ImportPick | null
    onPick: (pick: ImportPick | null) => void
}) {
    const importable = group.state === "importable"
    const pickState = groupPickState(pick, fullGroup)

    return (
        <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                    {importable && (
                        <GroupCheckbox
                            state={pickState}
                            onChange={() => onPick(toggleGroup(pick, fullGroup))}
                            label={`Pick every ${group.name} indexer`}
                        />
                    )}
                    <h3 className="text-xs font-bold text-fg truncate">{group.name}</h3>
                    {group.state === "added" && (
                        <StatusChip tone="neutral" dot={false}>
                            Already added
                        </StatusChip>
                    )}
                </div>
                {group.state === "added" && group.slug && (
                    <Link to={trackerPath({ slug: group.slug })} className="text-2xs font-semibold text-accent-fg hover:underline shrink-0">
                        Open tracker
                    </Link>
                )}
            </div>
            {group.state === "unmatched" && (
                <p className="px-1 text-2xs text-fg-muted">
                    These don't match any tracker definition, so they can't be imported. To track one, add a definition in{" "}
                    <Link to="/settings?tab=definitions" className="font-semibold text-accent-fg hover:underline">
                        Settings → Definitions
                    </Link>
                    .
                </p>
            )}
            {group.candidates.map((candidate) => (
                <IndexerRow
                    key={candidate.prowlarr_id}
                    name={candidate.name || `Indexer #${candidate.prowlarr_id}`}
                    url={candidate.url}
                    enabled={candidate.enabled}
                    selected={pick?.slug === group.slug && pick.prowlarrIds.includes(candidate.prowlarr_id)}
                    onToggle={() => onPick(toggleCandidate(pick, group, candidate))}
                    disabled={!importable}
                    tags={
                        group.state === "unmatched" && (
                            <StatusChip tone="neutral" dot={false}>
                                No definition
                            </StatusChip>
                        )
                    }
                />
            ))}
        </section>
    )
}

// A group's checkbox: ticked when all its indexers are picked, a dash when some are.
function GroupCheckbox({ state, onChange, label }: { state: "all" | "some" | "none"; onChange: () => void; label: string }) {
    const ref = useRef<HTMLInputElement>(null)
    useEffect(() => {
        if (ref.current) ref.current.indeterminate = state === "some"
    }, [state])
    return (
        <input
            ref={ref}
            type="checkbox"
            checked={state === "all"}
            onChange={onChange}
            aria-label={label}
            className="rounded border-line-emphasis bg-raised text-accent-fg focus:ring-focus h-4 w-4 cursor-pointer"
        />
    )
}
