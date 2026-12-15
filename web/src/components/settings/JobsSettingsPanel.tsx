import { queries } from "../../api/queries";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queueJob } from "../../api/jobs";
import { queryKeys } from "../../api/queryKeys";
import { getApiErrorMessage } from "../../api/client";
import type { Job } from "../../types/job";
import { useSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { useNow } from "../../hooks/useNow";
import { trackerPath } from "../../utils/trackers";
import { formatDuration, formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { SOURCE_LABELS, isDataSource } from "../../utils/sources";
import { RefreshButton } from "../common/RefreshButton";
import { Alert } from "../ui/Alert";
import { IconButton } from "../ui/Button";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { CogIcon, PlayIcon, SyncIcon, TargetIcon, UploadArrowIcon } from "../ui/icons";
import { FreeleechIcon } from "../tracker/ProgressionIcons";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

// Each job type's name and icon.
const CATEGORIES: Record<string, { label: string; icon?: ReactNode }> = {
    tracker_sync: { label: "Tracker sync", icon: <SyncIcon /> },
    automation_job: { label: "Automation", icon: <CogIcon /> },
    target_job: { label: "Target check", icon: <TargetIcon /> },
    version: { label: "Update check", icon: <UploadArrowIcon /> },
    tracker_event_check: { label: "Event check", icon: <FreeleechIcon /> },
};

// Shared widths, so the header lines up with every row.
const EVERY_CELL = "w-16 shrink-0 text-right";
const LAST_CELL = "hidden md:block w-24 shrink-0 text-right";
const NEXT_CELL = "w-24 shrink-0 text-right";
const ACTION_CELL = "w-8 shrink-0 flex justify-end";
const HEADER_TEXT = "whitespace-nowrap text-3xs font-semibold uppercase tracking-wider text-fg-subtle";

// Go's zero time, sent for a job that has never run.
function isUnset(date: string): boolean {
    return !date || date.startsWith("0001-01-01");
}

// Queues the job for the scheduler's next tick. One-shot jobs get no button:
// running one early fires it now and the scheduler then deletes it.
function RunJobButton({ job }: { job: Job }) {
    const toast = useToast();
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const label = CATEGORIES[job.category]?.label ?? job.category;

    async function run() {
        setBusy(true);
        try {
            await queueJob(job.id);
            toast.success(`${label} queued, runs within 30 seconds`);
            await queryClient.invalidateQueries({ queryKey: queryKeys.jobs.list() });
        } catch (err) {
            toast.error(getApiErrorMessage(err, "Couldn't queue the job."));
        } finally {
            setBusy(false);
        }
    }

    return (
        <IconButton
            variant="ghost"
            size="sm"
            onClick={run}
            busy={busy}
            disabled={busy}
            aria-label="Run now"
            title="Run now. Starts on the scheduler's next tick, within 30 seconds."
            icon={<PlayIcon />}
        />
    );
}

export function JobsSettingsPanel() {
    const { settings } = useSettings();
    // Ticks so "Due now" and the relative times stay current while the tab is open.
    const now = useNow(30_000);
    const jobsQuery = useQuery(queries.jobs.list());
    // Trackers and automations only name the jobs, so a failure there falls
    // back to their IDs rather than hiding the list.
    const { data: trackers } = useQuery(queries.trackers.list());
    const { data: automations } = useQuery(queries.automations.list());

    const trackersBySlug = useMemo(() => new Map((trackers ?? []).map((t) => [t.slug, t])), [trackers]);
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
            <span className="text-fg-subtle">{fallback}</span>
        ) : (
            <span title={getTimestampTooltip(date, settings.timeFormat)}>{formatTimestamp(date, settings.timeFormat)}</span>
        );

    const nextRun = (date: string) =>
        !isUnset(date) && new Date(date).getTime() <= now ? (
            <span title={getTimestampTooltip(date, settings.timeFormat)}>Due now</span>
        ) : (
            time(date, "—")
        );

    const linkClass = "hover:text-accent-fg hover:underline";

    // What the job runs for, shown under its type.
    const subject = (job: Job): ReactNode => {
        const payload = job.payload ?? {};
        if (job.category === "tracker_sync") {
            const tracker = trackersBySlug.get(payload.tracker_slug);
            const source = isDataSource(payload.source) ? SOURCE_LABELS[payload.source] : payload.source;
            return (
                <>
                    {tracker ? (
                        <Link to={trackerPath(tracker)} className={linkClass}>{tracker.name}</Link>
                    ) : (
                        payload.tracker_slug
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
        if (job.category === "version") {
            return (
                <Link to="/settings?tab=about" className={linkClass}>
                    New releases on GitHub
                </Link>
            );
        }
        if (job.category === "tracker_event_check") {
            return "Starts and ends freeleech events on time";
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
                actions={<RefreshButton onClick={() => jobsQuery.refetch()} busy={jobsQuery.isLoading || jobsQuery.isRefetching} what="jobs" />}
            >
                {jobsQuery.isLoading ? (
                    <SectionSkeleton />
                ) : jobs.length === 0 ? (
                    !jobsQuery.error && <SectionEmpty message="Nothing is scheduled. Adding a tracker with an API, or an automation, schedules its job." />
                ) : (
                    <div className="-mx-2">
                        <div className={`flex items-center gap-3 px-2 pb-2 border-b border-line-subtle ${HEADER_TEXT}`}>
                            <span className="flex-1 min-w-0">Job</span>
                            <span className={EVERY_CELL}>Every</span>
                            <span className={LAST_CELL}>Last run</span>
                            <span className={NEXT_CELL}>Next run</span>
                            <span className={ACTION_CELL} />
                        </div>
                        <ul className="divide-y divide-line-subtle">
                            {jobs.map((job) => (
                                <li key={job.id} className="flex items-center gap-3 px-2 py-2.5 text-xs text-fg-secondary">
                                    <span className="flex-1 min-w-0 flex items-center gap-2.5">
                                        <span className="w-4 shrink-0 flex text-fg-subtle [&>svg]:w-4 [&>svg]:h-4">
                                            {CATEGORIES[job.category]?.icon}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-semibold text-fg">
                                                {CATEGORIES[job.category]?.label ?? job.category}
                                            </span>
                                            <span className="block text-2xs text-fg-muted truncate">{subject(job)}</span>
                                        </span>
                                    </span>
                                    <span className={`${EVERY_CELL} tabular-nums`}>
                                        {job.cooldown_seconds === -1 ? "Once" : job.cooldown_seconds === 0 ? "Each tick" : formatDuration(job.cooldown_seconds)}
                                    </span>
                                    <span className={`${LAST_CELL} tabular-nums`}>{time(job.last_run, "Never")}</span>
                                    <span className={`${NEXT_CELL} tabular-nums font-semibold text-fg`}>{nextRun(job.next_run)}</span>
                                    <span className={ACTION_CELL}>{job.cooldown_seconds !== -1 && <RunJobButton job={job} />}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </SectionCard>
        </div>
    );
}
