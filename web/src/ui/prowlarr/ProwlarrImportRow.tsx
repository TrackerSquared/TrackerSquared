import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../../api/queries"
import { useDefinitions } from "../../hooks/useDefinitions"
import { Button } from "../../components/ui/Button"
import { groupCandidates, importSummary } from "./importGroups"
import { ImportIndexersDrawer } from "./ImportIndexersDrawer"

// The Prowlarr settings card's import row: how many trackers Prowlarr could
// add, and a button to pick one. Picking opens the add-tracker wizard filled
// in from the indexers, as the Add Tracker button's import does.
export function ProwlarrImportRow() {
    const navigate = useNavigate()
    const candidatesQuery = useQuery(queries.prowlarr.importCandidates())
    const trackersQuery = useQuery(queries.trackers.list())
    const { definitions } = useDefinitions()
    const [open, setOpen] = useState(false)

    const summary = useMemo(
        () =>
            candidatesQuery.data && trackersQuery.data
                ? importSummary(groupCandidates(candidatesQuery.data, definitions, trackersQuery.data))
                : null,
        [candidatesQuery.data, trackersQuery.data, definitions],
    )

    const detail = candidatesQuery.error
        ? "Couldn't read Prowlarr's indexers."
        : !summary
          ? "Checking Prowlarr..."
          : [
                `${summary.ready} ready`,
                summary.added > 0 && `${summary.added} added`,
                summary.unsupported > 0 && `${summary.unsupported} unsupported`,
            ]
                .filter(Boolean)
                .join(" · ")

    return (
        <div className="p-4 rounded-xl bg-well border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
                <div className="text-xs font-bold text-fg-secondary">Import trackers</div>
                <p className="text-2xs text-fg-muted mt-0.5">
                    Add a tracker from indexers you already have in Prowlarr. {detail}
                </p>
            </div>
            <Button
                size="sm"
                className="shrink-0 self-start sm:self-auto"
                onClick={() => setOpen(true)}
                disabled={summary?.ready === 0}
                title={summary?.ready === 0 ? "Nothing in Prowlarr left to import" : undefined}
            >
                Import from Prowlarr
            </Button>

            <ImportIndexersDrawer
                isOpen={open}
                onClose={() => setOpen(false)}
                onSelect={(selection) => navigate(`/trackers/new?prowlarr=${selection.prowlarrIds.join(",")}`)}
            />
        </div>
    )
}
