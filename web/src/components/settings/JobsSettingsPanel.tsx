import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { getJobs } from "../../api/jobs";
import { getTrackers } from "../../api/tracker";
import { getAutomations } from "../../api/automation";
import type { Job } from "../../types/job";
import type { Tracker } from "../../types/tracker";
import type { Automation } from "../../types/automation";
import { useSettings } from "../../context/SettingsContext";
import { trackerPath } from "../../utils/trackers";

function formatSeconds(secs: number): string {
    if (!secs) return "—";
    if (secs < 60) return `${secs}s`;
    if (secs < 3600) return `${Math.round(secs / 60)}m`;
    if (secs < 86400) {
        const hours = (secs / 3600).toFixed(1).replace(/\.0$/, "");
        return `${hours}h`;
    }
    const days = (secs / 86400).toFixed(1).replace(/\.0$/, "");
    return `${days}d`;
}

function formatRelativeTime(dateStr: string): string {
    if (!dateStr || dateStr.startsWith("0001-01-01")) return "Never";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const diffMs = date.getTime() - Date.now();
    const isPast = diffMs < 0;
    const absDiffSec = Math.floor(Math.abs(diffMs) / 1000);

    let formatted: string;
    if (absDiffSec < 60) formatted = `${absDiffSec}s`;
    else if (absDiffSec < 3600) formatted = `${Math.floor(absDiffSec / 60)}m`;
    else if (absDiffSec < 86400) formatted = `${Math.floor(absDiffSec / 3600)}h`;
    else formatted = `${Math.floor(absDiffSec / 86400)}d`;

    return isPast ? `${formatted} ago` : `in ${formatted}`;
}

function formatAbsoluteTime(dateStr: string): string {
    if (!dateStr || dateStr.startsWith("0001-01-01")) return "—";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    return date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

export function JobsSettingsPanel() {
    const { settings } = useSettings();
    const [jobs, setJobs] = useState<Job[]>([]);
    const [trackersMap, setTrackersMap] = useState<Record<string, Tracker>>({});
    const [automationsMap, setAutomationsMap] = useState<Record<string, Automation>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadJobs = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [data, trackersList, automationsList] = await Promise.all([
                getJobs(),
                getTrackers().catch(() => [] as Tracker[]),
                getAutomations().catch(() => [] as Automation[]),
            ]);
            setJobs(data);
            const tMap: Record<string, Tracker> = {};
            for (const t of trackersList) tMap[String(t.id)] = t;
            setTrackersMap(tMap);
            const aMap: Record<string, Automation> = {};
            for (const a of automationsList) aMap[String(a.id)] = a;
            setAutomationsMap(aMap);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load jobs";
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;
        Promise.all([
            getJobs(),
            getTrackers().catch(() => [] as Tracker[]),
            getAutomations().catch(() => [] as Automation[]),
        ])
            .then(([data, trackersList, automationsList]) => {
                if (!isMounted) return;
                setJobs(data);
                const tMap: Record<string, Tracker> = {};
                for (const t of trackersList) tMap[String(t.id)] = t;
                setTrackersMap(tMap);
                const aMap: Record<string, Automation> = {};
                for (const a of automationsList) aMap[String(a.id)] = a;
                setAutomationsMap(aMap);
                setLoading(false);
            })
            .catch((err: unknown) => {
                if (!isMounted) return;
                const msg = err instanceof Error ? err.message : "Failed to load jobs";
                setError(msg);
                setLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, []);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Jobs & Scheduler</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Inspect active background synchronization and automation schedules.</p>
                </div>
                <button
                    type="button"
                    onClick={loadJobs}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                >
                    <svg className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"}`} fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                    </svg>
                    Refresh Jobs
                </button>
            </div>

            {error && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                    <span className="font-semibold">Error:</span> {error}
                </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Active Scheduled Tasks</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Recurring background workers managed by the Go scheduler.
                        </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                        {jobs.length} {jobs.length === 1 ? "Job" : "Jobs"}
                    </span>
                </div>

                {loading ? (
                    <div className="p-12 text-center text-slate-400 dark:text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
                        <svg className="w-5 h-5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>Loading scheduler tasks...</span>
                    </div>
                ) : jobs.length === 0 ? (
                    <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-xs space-y-1">
                        <p className="font-semibold text-slate-700 dark:text-slate-200">No Scheduled Jobs Found</p>
                        <p className="text-slate-400 dark:text-slate-500">Add trackers or automations to register automated background tasks.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                                    <th className="py-3 px-4">Job ID</th>
                                    <th className="py-3 px-4">Category</th>
                                    <th className="py-3 px-4">Payload Target</th>
                                    <th className="py-3 px-4">Frequency</th>
                                    <th className="py-3 px-4">Last Run</th>
                                    <th className="py-3 px-4">Next Run</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                                {jobs.map((job) => {
                                    const payload = (job.payload || {}) as Record<string, string | undefined>;
                                    const trackerId = payload.tracker_id ?? payload.trackerId ?? payload.trackerID;
                                    const automationId = payload.automation_id ?? payload.automationId ?? payload.automationID;

                                    const tracker = trackerId ? trackersMap[String(trackerId)] : undefined;
                                    const automation = automationId ? automationsMap[String(automationId)] : undefined;

                                    const otherEntries = Object.entries(payload).filter(
                                        ([k, v]) => v != null && !["tracker_id", "trackerId", "trackerID", "automation_id", "automationId", "automationID"].includes(k)
                                    );

                                    const hasAnyTarget = Boolean(trackerId || automationId || otherEntries.length > 0);

                                    return (
                                        <tr key={job.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50 transition-colors">
                                            <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 font-semibold">
                                                #{job.id}
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                                    job.category === "tracker_sync"
                                                        ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60"
                                                        : job.category === "automation_job"
                                                        ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60"
                                                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                                }`}>
                                                    {job.category}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4">
                                                {hasAnyTarget ? (
                                                    <div className="flex flex-col gap-1">
                                                        {trackerId && !tracker && (
                                                            <span className="font-semibold text-slate-500 dark:text-slate-400">Tracker #{trackerId}</span>
                                                        )}
                                                        {tracker && (
                                                            <Link
                                                                to={trackerPath(tracker)}
                                                                className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline font-semibold group w-fit"
                                                            >
                                                                <svg className="w-3.5 h-3.5 text-blue-500 shrink-0 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                                                                </svg>
                                                                <span>{tracker.name || `Tracker #${trackerId}`}</span>
                                                            </Link>
                                                        )}
                                                        {automationId && (
                                                            <Link
                                                                to="/automations"
                                                                className="inline-flex items-center gap-1.5 text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 hover:underline font-semibold group w-fit"
                                                            >
                                                                <svg className="w-3.5 h-3.5 text-purple-500 shrink-0 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                                                                </svg>
                                                                <span>{automation ? automation.name : `Automation #${automationId}`}</span>
                                                            </Link>
                                                        )}
                                                        {otherEntries.length > 0 && (
                                                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                                                {otherEntries.map(([k, v]) => `${k}: ${v}`).join(", ")}
                                                            </span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="font-mono text-slate-400 dark:text-slate-500 text-[11px]">—</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 font-mono text-slate-800 dark:text-slate-200">
                                                {formatSeconds(job.cooldown_seconds)}
                                            </td>
                                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                                <div>
                                                    {settings.timeFormat === "absolute"
                                                        ? formatAbsoluteTime(job.last_run)
                                                        : formatRelativeTime(job.last_run)}
                                                </div>
                                                <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                                    {settings.timeFormat === "absolute"
                                                        ? formatRelativeTime(job.last_run)
                                                        : formatAbsoluteTime(job.last_run)}
                                                </div>
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="text-blue-700 dark:text-blue-400 font-semibold">
                                                    {settings.timeFormat === "absolute"
                                                        ? formatAbsoluteTime(job.next_run)
                                                        : formatRelativeTime(job.next_run)}
                                                </div>
                                                <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                                    {settings.timeFormat === "absolute"
                                                        ? formatRelativeTime(job.next_run)
                                                        : formatAbsoluteTime(job.next_run)}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
