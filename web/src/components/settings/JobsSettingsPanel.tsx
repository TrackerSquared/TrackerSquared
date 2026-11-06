import { queryKeys } from "../../api/queryKeys";
import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "../../hooks/useQuery";
import { getJobs } from "../../api/jobs";
import { getTrackers } from "../../api/tracker";
import { getAutomations } from "../../api/automation";
import { getApiErrorMessage } from "../../api/client";
import type { Job } from "../../types/job";
import type { Tracker } from "../../types/tracker";
import type { Automation } from "../../types/automation";
import { useSettings } from "../../context/SettingsContext";
import { useNow } from "../../hooks/useNow";
import { trackerPath } from "../../utils/trackers";
import { formatDuration, formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { SOURCE_LABELS, isDataSource } from "../../utils/sources";
import { RefreshButton } from "../common/RefreshButton";
import { Alert } from "../ui/Alert";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { CogIcon, SyncIcon, TargetIcon } from "../ui/icons";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

// Each job type's name and icon.
const CATEGORIES: Record<string, { label: string; icon?: ReactNode }> = {
    tracker_sync: { label: "Tracker sync", icon: <SyncIcon /> },
    automation_job: { label: "Automation", icon: <CogIcon /> },
    target_job: { label: "Target check", icon: <TargetIcon /> },
};

// Shared widths, so the header lines up with every row.
const EVERY_CELL = "w-16 shrink-0 text-right";
const LAST_CELL = "hidden md:block w-24 shrink-0 text-right";
const NEXT_CELL = "w-24 shrink-0 text-right";
const HEADER_TEXT = "whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500";

// Go's zero time, sent for a job that has never run.
function isUnset(date: string): boolean {
    return !date || date.startsWith("0001-01-01");
}

export function JobsSettingsPanel() {
    const { settings } = useSettings();
    // Ticks so "Due now" and the relative times stay current while the tab is open.
    const now = useNow(30_000);
    const jobsQuery = useQuery<Job[]>(queryKeys.jobs.list(), () => getJobs(), { staleTimeMs: 30_000 });
    // Trackers and automations only name the jobs, so a failure there falls
    // back to their IDs rather than hiding the list.
    const { data: trackers } = useQuery<Tracker[]>(queryKeys.trackers.list(), () => getTrackers());
    const { data: automations } = useQuery<Automation[]>(queryKeys.automations.list(), () => getAutomations());

    const trackersById = useMemo(() => new Map((trackers ?? []).map((t) => [String(t.id), t])), [trackers]);
    const automationsById = useMemo(() => new Map((automations ?? []).map((a) => [String(a.id), a])), [automations]);

    // Soonest first; jobs that have never been scheduled go last.
    const jobs = useMemo(
        () =>
            [...(jobsQuery.data ?? [])].sort((a, b) => {
                const at = isUnset(a.next_run) ? Infinity : new Date(a.next_run).getTime();
                const bt = isUnset(b.next_run) ? Infinity : new Date(b.next_run).getTime();
                return at - bt;
            }),
        [jobsQuery.data]
    );

    const time = (date: string, fallback: string) =>
        isUnset(date) ? (
            <span className="text-slate-400 dark:text-slate-500">{fallback}</span>
        ) : (
            <span title={getTimestampTooltip(date, settings.timeFormat)}>{formatTimestamp(date, settings.timeFormat)}</span>
        );

    const nextRun = (date: string) =>
        !isUnset(date) && new Date(date).getTime() <= now ? (
            <span title={getTimestampTooltip(date, settings.timeFormat)}>Due now</span>
        ) : (
            time(date, "—")
        );

    const linkClass = "hover:text-blue-600 dark:hover:text-blue-400 hover:underline";

    // What the job runs for, shown under its type.
    const subject = (job: Job): ReactNode => {
        const payload = job.payload ?? {};
        if (job.category === "tracker_sync") {
            const tracker = trackersById.get(payload.tracker_id);
            const source = isDataSource(payload.source) ? SOURCE_LABELS[payload.source] : payload.source;
            return (
                <>
                    {tracker ? (
                        <Link to={trackerPath(tracker)} className={linkClass}>{tracker.name}</Link>
                    ) : (
                        `Tracker #${payload.tracker_id}`
                    )}
                    {source && ` · ${source}`}
                </>
            );
        }
        if (job.category === "automation_job") {
            const automation = automationsById.get(payload.automation_id);
            return (
                <Link to="/automations" className={linkClass}>
                    {automation?.name ?? `Automation #${payload.automation_id}`}
                </Link>
            );
        }
        if (job.category === "target_job") {
            return (
                <Link to="/targets" className={linkClass}>
                    All targets
                </Link>
            );
        }
        // A category this page doesn't know yet: show what it carries.
        const entries = Object.entries(payload);
        return entries.length > 0 ? <span className="font-mono">{entries.map(([k, v]) => `${k}: ${v}`).join(", ")}</span> : null;
    };

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="Jobs" subtitle="Everything the server runs on a schedule." />

            {jobsQuery.error && <Alert tone="error">Couldn't load jobs: {getApiErrorMessage(jobsQuery.error)}</Alert>}

            <SectionCard
                title="Scheduled jobs"
                badge={!jobsQuery.isLoading && <CountBadge count={jobs.length} noun="job" />}
                actions={<RefreshButton onClick={() => jobsQuery.refetch(true)} busy={jobsQuery.isLoading || jobsQuery.isUpdating} what="jobs" />}
            >
                {jobsQuery.isLoading ? (
                    <SectionSkeleton />
                ) : jobs.length === 0 ? (
                    !jobsQuery.error && <SectionEmpty message="Nothing is scheduled. Adding a tracker with an API, or an automation, schedules its job." />
                ) : (
                    <div className="-mx-2">
                        <div className={`flex items-center gap-3 px-2 pb-2 border-b border-slate-100 dark:border-slate-800 ${HEADER_TEXT}`}>
                            <span className="flex-1 min-w-0">Job</span>
                            <span className={EVERY_CELL}>Every</span>
                            <span className={LAST_CELL}>Last run</span>
                            <span className={NEXT_CELL}>Next run</span>
                        </div>
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                            {jobs.map((job) => (
                                // TODO(backend): a "Run now" button could go at the end of this
                                // row once POST /api/jobs/{id}/run exists.
                                <li key={job.id} className="flex items-center gap-3 px-2 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                                    <span className="flex-1 min-w-0 flex items-center gap-2.5">
                                        <span className="w-4 shrink-0 flex text-slate-400 dark:text-slate-500 [&>svg]:w-4 [&>svg]:h-4">
                                            {CATEGORIES[job.category]?.icon}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                                                {CATEGORIES[job.category]?.label ?? job.category}
                                            </span>
                                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{subject(job)}</span>
                                        </span>
                                    </span>
                                    <span className={`${EVERY_CELL} tabular-nums`}>
                                        {job.cooldown_seconds === -1 ? "Once" : formatDuration(job.cooldown_seconds)}
                                    </span>
                                    <span className={`${LAST_CELL} tabular-nums`}>{time(job.last_run, "Never")}</span>
                                    <span className={`${NEXT_CELL} tabular-nums font-semibold text-slate-800 dark:text-slate-200`}>{nextRun(job.next_run)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </SectionCard>
        </div>
    );
}
