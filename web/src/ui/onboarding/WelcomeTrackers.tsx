import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { getApiErrorMessage } from "../../api/client";
import { useDefinitions } from "../../hooks/useDefinitions";
import { usedDefinitionSlugs } from "../tracker-settings/trackerDetails";
import { Alert } from "../../components/ui/Alert";
import { buttonClass } from "../../components/ui/buttonStyles";
import { HELP_CLASS } from "../../components/ui/formStyles";
import { CountBadge, SectionCard, SectionSkeleton } from "../../components/ui/SectionCard";
import { StatusChip } from "../../components/ui/StatusChip";
import { TrackerAvatar } from "../../components/ui/TrackerAvatar";
import { PlusIcon } from "../../components/ui/icons";

// Every tracker the app can read, each opening the add tracker wizard already
// set to it. The wizard comes back here when it finishes or is cancelled, and
// the list refreshes itself, so trackers can be added one after another.
export function WelcomeTrackers() {
    const { definitions, isLoading: definitionsLoading } = useDefinitions();
    const trackersQuery = useQuery(queries.trackers.list());
    const trackers = trackersQuery.data ?? [];
    const added = new Set(usedDefinitionSlugs(definitions, trackers));
    const sorted = [...definitions].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    const loading = definitionsLoading || trackersQuery.isPending;

    return (
        <SectionCard title="Supported trackers" badge={!loading && <CountBadge count={added.size} noun="tracker" />}>
            {trackersQuery.error && <Alert tone="error">Couldn't load your trackers: {getApiErrorMessage(trackersQuery.error)}</Alert>}

            {loading ? (
                <SectionSkeleton />
            ) : (
                <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {sorted.map((d) => (
                        <li key={d.slug} className="px-2 py-2.5 flex items-center gap-3">
                            <TrackerAvatar slug={d.slug} label={d.abbr} name={d.name} size="sm" variant="blue" />
                            <div className="flex-1 min-w-0">
                                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{d.name}</div>
                                {d.default_urls?.[0] && (
                                    <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">{d.default_urls[0]}</div>
                                )}
                            </div>
                            {added.has(d.slug) ? (
                                <StatusChip tone="ok">Added</StatusChip>
                            ) : (
                                <Link to={`/trackers/new?definition=${encodeURIComponent(d.slug)}`} className={buttonClass("secondary", "sm")}>
                                    <PlusIcon />
                                    Set up
                                </Link>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <p className={HELP_CLASS}>
                Tracker not listed? Add a definition for it in{" "}
                <Link to="/settings?tab=definitions" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                    Settings → Tracker Definitions
                </Link>
                , then come back here.
            </p>
        </SectionCard>
    );
}
