import { Link } from "react-router-dom"
import { useDefinitions } from "../../hooks/useDefinitions"
import { usePathwayTrackers } from "../../hooks/usePathways"
import { pathwayTrackerPath } from "../../utils/pathwayDirectory"
import { TrackerAvatar } from "../ui/TrackerAvatar"
import { NotFound } from "../../pages/NotFound"
import { BackLink } from "../common/BackLink"

// /trackers/<slug> for a tracker the user hasn't added. If the slug is a known
// definition, say so and point at its pathways page and the add wizard;
// otherwise it's just a missing page.
export function NotTrackingPage({ slug }: { slug: string }) {
    const { definitions, isLoading } = useDefinitions()
    const { findByName } = usePathwayTrackers()
    const target = slug.trim().toLowerCase()
    const definition = definitions.find((d) => d.slug === target)

    if (!definition) {
        // Wait for the definitions rather than flashing a 404 first.
        return isLoading ? null : <NotFound />
    }

    // The dataset's entry for this tracker, if it has one (names matched ignoring case).
    const pathwaysEntry = findByName(definition.name)

    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <div>
                <BackLink />
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center shadow-sm max-w-lg mx-auto">
                <div className="flex justify-center mb-5">
                    <TrackerAvatar slug={definition.slug} label={definition.abbr} name={definition.name} size="lg" variant="blue" />
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
                    You're not tracking {definition.name}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
                    {pathwaysEntry
                        ? "Add it to start tracking your stats, or see how you could get an invite."
                        : "Add it to start tracking your stats."}
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link
                        to="/trackers/new"
                        className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-xs"
                    >
                        Add Tracker
                    </Link>
                    {pathwaysEntry && (
                        <Link
                            to={pathwayTrackerPath(pathwaysEntry.name)}
                            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all"
                        >
                            View Pathways
                        </Link>
                    )}
                </div>
            </div>
        </div>
    )
}
