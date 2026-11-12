import { queries } from "../../api/queries";
import { useQuery } from "@tanstack/react-query";
import { useTrackerQui } from "../../hooks/useTrackerQui";
import type { Definition, Source, Tracker } from "../../types/tracker";
import { formatCooldown } from "../../utils/binaryUnits";
import { TrackerAvatar } from "../../components/ui/TrackerAvatar";
import type { TrackerDetailsValue } from "../tracker-settings/trackerDetails";
import type { AddTrackerStep } from "./steps";
import { SummaryCard, SummaryItem, type SummaryItemState } from "../../components/wizard/SummaryParts";

interface SummaryStepProps {
    tracker: Tracker;
    details: TrackerDetailsValue;
    definition?: Definition;
    sources: Source[];
    hasCredentials: boolean;
    // Which optional steps were shown, so only those get a card.
    includesApi: boolean;
    includesUserscript: boolean;
    onEdit: (step: AddTrackerStep) => void;
}

function sourceItem(sources: Source[], name: Source["source"], label: string): { state: SummaryItemState; text: string } {
    const s = sources.find((x) => x.source === name);
    if (!s) return { state: "off", text: `${label} off` };
    return { state: "done", text: name === "userscript" ? `${label} on` : `${label} every ${formatCooldown(s.frequency)}` };
}

// What the wizard set up, at a glance, with a way back to each step.
export function SummaryStep({ tracker, details, definition, sources, hasCredentials, includesApi, includesUserscript, onEdit }: SummaryStepProps) {
    // Shared with the integration components that edit these, so changes made
    // there show here.
    const qui = useTrackerQui(tracker.id);
    const indexersQuery = useQuery(queries.tracker.prowlarrIndexers(tracker.id));
    const quiDomains = qui.isLoading ? null : qui.quiTracker?.tracker_urls?.length ?? 0;
    const indexerCount = indexersQuery.data?.length ?? null;

    const api = sourceItem(sources, "api", "API sync");
    const userscript = sourceItem(sources, "userscript", "Userscript sync");
    const quiSync = sourceItem(sources, "qui", "qui sync");

    return (
        <div className="space-y-4">
            {/* Who it is */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <TrackerAvatar slug={details.definitionSlug} label={definition?.abbr} name={details.name} size="md" variant="blue" />
                    <div className="min-w-0">
                        <div className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">{details.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">{details.url}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{definition?.name ?? details.definitionSlug}</span>
                            <span aria-hidden>·</span>
                            <span>
                                Joined {details.autoJoinDate || !details.joinDate ? "— filled in on first sync" : details.joinDate}
                            </span>
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => onEdit("details")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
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
                <SummaryCard title="Integrations" onEdit={() => onEdit("integrations")}>
                    <SummaryItem state={qui.error ? "warn" : quiDomains ? "done" : quiSync.state === "done" ? "warn" : "off"}>
                        {qui.error
                            ? "Couldn't check qui"
                            : quiDomains === null
                            ? "Checking qui…"
                            : quiDomains > 0
                            ? `qui linked (${quiDomains} domain${quiDomains === 1 ? "" : "s"})`
                            : "qui not linked"}
                    </SummaryItem>
                    <SummaryItem state={quiSync.state}>{quiSync.text}</SummaryItem>
                    <SummaryItem state={indexersQuery.error ? "warn" : indexerCount ? "done" : "off"}>
                        {indexersQuery.error
                            ? "Couldn't check Prowlarr"
                            : indexerCount === null
                            ? "Checking Prowlarr…"
                            : indexerCount > 0
                            ? `${indexerCount} Prowlarr indexer${indexerCount === 1 ? "" : "s"}`
                            : "No Prowlarr indexers"}
                    </SummaryItem>
                </SummaryCard>
            </div>

        </div>
    );
}
