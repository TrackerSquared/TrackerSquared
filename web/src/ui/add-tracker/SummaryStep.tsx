import { queryKeys } from "../../api/queryKeys";
import { type ReactNode } from "react";
import { getTrackerIndexers } from "../../api/prowlarr";
import { useQuery } from "../../hooks/useQuery";
import { useTrackerQui } from "../../hooks/useTrackerQui";
import type { ProwlarrIndexer } from "../../types/prowlarr";
import type { Definition, Source, Tracker } from "../../types/tracker";
import { formatCooldown } from "../../utils/binaryUnits";
import { TrackerAvatar } from "../../components/ui/TrackerAvatar";
import type { TrackerDetailsValue } from "../tracker-settings/trackerDetails";
import type { AddTrackerStep } from "./steps";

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

// "done" is set up, "warn" is probably a mistake, "off" is simply not used.
type ItemState = "done" | "warn" | "off";

const STATE_STYLES: Record<ItemState, { icon: string; className: string }> = {
    done: { icon: "✓", className: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" },
    warn: { icon: "!", className: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300" },
    off: { icon: "–", className: "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500" },
};

function Item({ state, children }: { state: ItemState; children: ReactNode }) {
    const style = STATE_STYLES[state];
    return (
        <li className="flex items-center gap-2.5 text-xs">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${style.className}`}>
                {style.icon}
            </span>
            <span className={state === "off" ? "text-slate-500 dark:text-slate-400" : "text-slate-800 dark:text-slate-200 font-medium"}>
                {children}
            </span>
        </li>
    );
}

function Card({ title, step, onEdit, children }: { title: string; step: AddTrackerStep; onEdit: (s: AddTrackerStep) => void; children: ReactNode }) {
    return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-4">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">{title}</h3>
                <button
                    type="button"
                    onClick={() => onEdit(step)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                    Edit
                </button>
            </div>
            <ul className="space-y-2">{children}</ul>
        </div>
    );
}

function sourceItem(sources: Source[], name: Source["source"], label: string): { state: ItemState; text: string } {
    const s = sources.find((x) => x.source === name);
    if (!s) return { state: "off", text: `${label} off` };
    return { state: "done", text: name === "userscript" ? `${label} on` : `${label} every ${formatCooldown(s.frequency)}` };
}

// What the wizard set up, at a glance, with a way back to each step.
export function SummaryStep({ tracker, details, definition, sources, hasCredentials, includesApi, includesUserscript, onEdit }: SummaryStepProps) {
    // Shared with the integration components that edit these, so changes made
    // there show here.
    const qui = useTrackerQui(tracker.id);
    const indexersQuery = useQuery<ProwlarrIndexer[]>(queryKeys.tracker.prowlarrIndexers(tracker.id), () =>
        getTrackerIndexers(tracker.id)
    );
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
                    <Card title="API" step="api" onEdit={onEdit}>
                        <Item state={hasCredentials ? "done" : api.state === "done" ? "warn" : "off"}>
                            {hasCredentials ? "Credentials saved" : "No credentials saved"}
                        </Item>
                        <Item state={api.state}>{api.text}</Item>
                    </Card>
                )}
                {includesUserscript && (
                    <Card title="Userscript" step="userscript" onEdit={onEdit}>
                        <Item state={userscript.state}>{userscript.text}</Item>
                    </Card>
                )}
                <Card title="Integrations" step="integrations" onEdit={onEdit}>
                    <Item state={qui.error ? "warn" : quiDomains ? "done" : quiSync.state === "done" ? "warn" : "off"}>
                        {qui.error
                            ? "Couldn't check qui"
                            : quiDomains === null
                            ? "Checking qui…"
                            : quiDomains > 0
                            ? `qui linked (${quiDomains} domain${quiDomains === 1 ? "" : "s"})`
                            : "qui not linked"}
                    </Item>
                    <Item state={quiSync.state}>{quiSync.text}</Item>
                    <Item state={indexersQuery.error ? "warn" : indexerCount ? "done" : "off"}>
                        {indexersQuery.error
                            ? "Couldn't check Prowlarr"
                            : indexerCount === null
                            ? "Checking Prowlarr…"
                            : indexerCount > 0
                            ? `${indexerCount} Prowlarr indexer${indexerCount === 1 ? "" : "s"}`
                            : "No Prowlarr indexers"}
                    </Item>
                </Card>
            </div>

        </div>
    );
}
