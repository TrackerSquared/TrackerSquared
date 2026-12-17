import { queries } from "../../api/queries";
import { useQuery } from "@tanstack/react-query";
import { useTrackerQui } from "../../hooks/useTrackerQui";
import type { Definition, Source, Tracker, TrackerJoin } from "../../types/tracker";
import { useJoinSourceName } from "../../hooks/useJoinSourceName";
import { joinSummary } from "../../utils/join";
import { formatCooldown } from "../../utils/binaryUnits";
import { formatDate } from "../../utils/format";
import { TrackerAvatar } from "../../components/ui/TrackerAvatar";
import type { TrackerDetailsValue } from "../tracker-settings/trackerDetails";
import type { AddTrackerStep } from "./steps";
import { SummaryCard, SummaryItem, type SummaryItemState } from "../../components/wizard/SummaryParts";

interface SummaryStepProps {
    tracker: Tracker;
    details: TrackerDetailsValue;
    join: TrackerJoin;
    definition?: Definition;
    sources: Source[];
    hasCredentials: boolean;
    importedFromProwlarr?: boolean;
    // Which optional steps were shown, so only those get a card.
    includesApi: boolean;
    includesUserscript: boolean;
    includesQui: boolean;
    includesProwlarr: boolean;
    onEdit: (step: AddTrackerStep) => void;
}

function sourceItem(sources: Source[], name: Source["source"], label: string): { state: SummaryItemState; text: string } {
    const s = sources.find((x) => x.source === name);
    if (!s) return { state: "off", text: `${label} off` };
    return { state: "done", text: name === "userscript" ? `${label} on` : `${label} every ${formatCooldown(s.frequency)}` };
}

// What the wizard set up, at a glance, with a way back to each step.
export function SummaryStep({ tracker, details, join, definition, sources, hasCredentials, importedFromProwlarr = false, includesApi, includesUserscript, includesQui, includesProwlarr, onEdit }: SummaryStepProps) {
    // Shared with the integration components that edit these, so changes made
    // there show here.
    const qui = useTrackerQui(tracker.slug);
    // Read through Prowlarr, so only asked for when it's connected.
    const indexersQuery = useQuery({ ...queries.tracker.prowlarrIndexers(tracker.slug), enabled: includesProwlarr });
    const quiGroup = qui.isLoading ? null : qui.quiTracker?.group_name ?? "";
    const indexerCount = indexersQuery.data?.indexers.length ?? null;

    const api = sourceItem(sources, "api", "API sync");
    const userscript = sourceItem(sources, "userscript", "Userscript sync");
    const quiSync = sourceItem(sources, "qui", "qui sync");
    const nameOf = useJoinSourceName();
    const joinedHow = joinSummary(join, nameOf);

    return (
        <div className="space-y-4">
            {/* Who it is */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-line p-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <TrackerAvatar slug={details.definitionSlug} label={definition?.abbr} name={details.name} size="md" variant="blue" />
                    <div className="min-w-0">
                        <div className="text-base font-bold text-fg truncate">{details.name}</div>
                        <div className="text-xs text-fg-muted font-mono truncate">{details.url}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-fg-muted">
                            <span>{definition?.name ?? details.definitionSlug}</span>
                            <span aria-hidden>·</span>
                            <span>
                                Joined {details.autoJoinDate ? "— filled in on first sync" : (details.joinDate ? formatDate(details.joinDate, true) : "— not set")}
                            </span>
                            <span aria-hidden>·</span>
                            <span title={join.note ?? undefined}>{joinedHow ?? "How you joined — not set"}</span>
                            {importedFromProwlarr && (
                                <>
                                        <span aria-hidden>·</span>
                                        <span>Imported from Prowlarr</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => onEdit("details")}
                    className="text-xs font-semibold text-accent-fg hover:underline cursor-pointer shrink-0"
                >
                    Edit
                </button>
            </div>

            {/* What it collects from */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {includesApi && (
                    <SummaryCard title="API" onEdit={() => onEdit("api")}>
                        <SummaryItem state={hasCredentials ? "done" : api.state === "done" ? "warn" : "off"}>
                            {hasCredentials ? "Credentials saved" : "No credentials saved"}
                        </SummaryItem>
                        <SummaryItem state={api.state}>{api.text}</SummaryItem>
                    </SummaryCard>
                )}
                {includesUserscript && (
                    <SummaryCard title="Userscript" onEdit={() => onEdit("userscript")}>
                        <SummaryItem state={userscript.state}>{userscript.text}</SummaryItem>
                    </SummaryCard>
                )}
                {(includesQui || includesProwlarr) && (
                    <SummaryCard title="Integrations" onEdit={() => onEdit("integrations")}>
                        {includesQui && (
                            <>
                            <SummaryItem state={qui.error ? "warn" : quiGroup ? "done" : quiSync.state === "done" ? "warn" : "off"}>
                                {qui.error
                                    ? "Couldn't check qui"
                                    : quiGroup === null
                                    ? "Checking qui…"
                                    : quiGroup
                                    ? `qui linked (${quiGroup})`
                                    : "qui not linked"}
                            </SummaryItem>
                            <SummaryItem state={quiSync.state}>{quiSync.text}</SummaryItem>
                            </>
                        )}
                        {includesProwlarr && (
                            <SummaryItem state={indexersQuery.error ? "warn" : indexerCount ? "done" : "off"}>
                                {indexersQuery.error
                                    ? "Couldn't check Prowlarr"
                                    : indexerCount === null
                                    ? "Checking Prowlarr…"
                                    : indexerCount > 0
                                    ? `${indexerCount} Prowlarr indexer${indexerCount === 1 ? "" : "s"}`
                                    : "No Prowlarr indexers"}
                            </SummaryItem>
                        )}
                    </SummaryCard>
                )}
            </div>

        </div>
    );
}
