import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import { importErrorMessage } from "../api/prowlarrImport"
import type { Definition, Tracker } from "../types/tracker"
import { detailsForDefinition, type TrackerDetailsValue } from "../ui/tracker-settings/trackerDetails"
import { parseIdList, pickFromIds, selectionFor, type ImportSelection } from "../ui/prowlarr/importGroups"

interface UseProwlarrImportOptions {
    definitions: Definition[]
    // Undefined until loaded.
    trackers: Tracker[] | undefined
    setDetails: (details: TrackerDetailsValue) => void
}

// The add-tracker wizard's import state: which Prowlarr indexers it's importing
// from, if any, and the ?prowlarr=<ids> link that can start one. Applying an
// import fills in the details; nothing is created until the wizard's Next.
export function useProwlarrImport({ definitions, trackers, setDetails }: UseProwlarrImportOptions) {
    const [selection, setSelection] = useState<ImportSelection | null>(null)
    const [searchParams, setSearchParams] = useSearchParams()
    const param = searchParams.get("prowlarr")
    const [paramDone, setParamDone] = useState(param === null)
    const [paramProblem, setParamProblem] = useState<string | null>(null)
    const candidates = useQuery({ ...queries.prowlarr.importCandidates(), enabled: !paramDone })

    const apply = (next: ImportSelection) => {
        setSelection(next)
        setParamProblem(null)
        // The slug is set explicitly, so the import's tracker holds even if the
        // definitions haven't loaded.
        const def = definitions.find((d) => d.slug === next.slug)
        setDetails({ ...detailsForDefinition(def), definitionSlug: next.slug, name: next.name, url: next.url })
    }

    // Back to adding by hand, on the same tracker type with its usual address.
    const clear = () => {
        setSelection(null)
        if (selection) setDetails(detailsForDefinition(definitions.find((d) => d.slug === selection.slug)))
    }

    // Read the link once everything it's checked against has loaded. True for
    // the render that reads it too, so the wizard waits for it before
    // choosing its default tracker.
    const paramPending = !paramDone
    if (!paramDone && trackers && definitions.length > 0 && !candidates.isLoading) {
        setParamDone(true)
        const ids = parseIdList(param ?? "")
        const list = candidates.data ?? []
        const pick = ids && pickFromIds(ids, list, trackers)
        const picked = pick && selectionFor(pick, list, definitions)
        if (picked) apply(picked)
        else {
            setParamProblem(
                candidates.error
                    ? importErrorMessage(candidates.error)
                    : "The Prowlarr indexers you picked can't be imported together, or are already added. Pick again, or add a tracker below.",
            )
        }
    }

    // Once read, drop it from the URL, so a reload after clearing the import
    // doesn't start it again. Same page, so Back still leads where it did.
    useEffect(() => {
        if (!paramDone || !searchParams.has("prowlarr")) return
        setSearchParams(
            (prev) => {
                prev.delete("prowlarr")
                return prev
            },
            { replace: true, preventScrollReset: true },
        )
    }, [paramDone, searchParams, setSearchParams])

    return {
        selection,
        apply,
        clear,
        paramPending,
        paramProblem,
        dismissParamProblem: () => setParamProblem(null),
    }
}
