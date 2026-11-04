import { useCallback, useEffect, useState } from "react";
import { useTrackerQui } from "../../hooks/useTrackerQui";
import { useToast } from "../../context/ToastContext";
import { LinkQuiDrawer } from "./LinkQuiDrawer";
import type { QuiSyncMetric } from "../../types/qui";
import { IntegrationLogo } from "../../components/ui/IntegrationLogo";
import { SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard";
import { ICON_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../../components/ui/buttonStyles";
import { PENCIL_ICON, PLUS_ICON, REFRESH_ICON } from "../../components/ui/sectionIcons";
import { SourceSwitch } from "../tracker-settings/SourceSwitch";
import { getSources } from "../../api/sources";
import type { Source } from "../../types/tracker";

interface TrackerQuiSectionProps {
    trackerId: number;
    trackerName?: string;
    trackerUrl?: string;
    // Called after the qui sync switch changes, so the page can refresh.
    onSourceChange?: () => void;
}

const METRIC_LABELS: Record<QuiSyncMetric, { label: string; desc: string }> = {
    seedsize: { label: "Seed Size", desc: "Active torrent bytes in client" },
    seeding: { label: "Seeding Count", desc: "Active torrent count in client" },
    upload: { label: "Upload Traffic", desc: "Client uploaded bytes" },
    download: { label: "Download Traffic", desc: "Client downloaded bytes" },
};

export function TrackerQuiSection({ trackerId, trackerName, trackerUrl, onSourceChange }: TrackerQuiSectionProps) {
    const {
        quiTracker,
        isLoading,
        error,
        saveQui,
        unlinkQui,
        refetch,
    } = useTrackerQui(trackerId);
    const toast = useToast();

    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);

    // The qui sync source, switched on and off from this widget's header.
    const [quiSource, setQuiSource] = useState<Source | null>(null);
    const loadQuiSource = useCallback(async () => {
        try {
            const sources = await getSources(trackerId, true);
            setQuiSource(sources.find((s) => s.source === "qui") ?? null);
        } catch (err) {
            console.error("Failed to load qui source", err);
        }
    }, [trackerId]);
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadQuiSource();
    }, [loadQuiSource]);

    const handleSave = async (data: { tracker_urls: string[]; sync_metrics: QuiSyncMetric[] }) => {
        const result = await saveQui(data);
        if (result.success) {
            toast.success(`Successfully linked ${data.tracker_urls.length} announce domain${
                data.tracker_urls.length === 1 ? "" : "s"
            } to ${trackerName || "this tracker"}.`);
        } else {
            toast.error(result.message || "An error occurred while communicating with qui.");
            throw new Error(result.message);
        }
    };

    const handleUnlink = async () => {
        const result = await unlinkQui();
        if (result.success) {
            toast.success(`Removed qui integration from ${trackerName || "this tracker"}.`);
        } else {
            toast.error(result.message || "Failed to remove qui integration.");
            throw new Error(result.message);
        }
    };

    const isLinked = Boolean(quiTracker && quiTracker.tracker_urls && quiTracker.tracker_urls.length > 0);

    return (
        <>
            <SectionCard
                title="qui"
                icon={<IntegrationLogo name="qui" size="xs" />}
                actions={
                    isLinked && (
                        <>
                            <SourceSwitch
                                trackerId={trackerId}
                                name="qui"
                                source={quiSource}
                                size="sm"
                                onChanged={async () => {
                                    await loadQuiSource();
                                    onSourceChange?.();
                                }}
                            />
                            <button type="button" onClick={() => setIsLinkModalOpen(true)} className={SECONDARY_BUTTON_CLASS}>
                                {PENCIL_ICON}
                                <span>Manage Domains & Metrics</span>
                            </button>
                            <button type="button" onClick={refetch} title="Refresh qui settings" className={ICON_BUTTON_CLASS}>
                                {REFRESH_ICON}
                            </button>
                        </>
                    )
                }
            >
                {isLoading && !quiTracker ? (
                    <SectionSkeleton />
                ) : !isLinked ? (
                    <SectionEmpty
                        message="Pull seed size and seeding counts for this tracker from your qBittorrent client through qui."
                        action={
                            <button type="button" onClick={() => setIsLinkModalOpen(true)} className={PRIMARY_BUTTON_CLASS}>
                                {PLUS_ICON}
                                <span>Link qui</span>
                            </button>
                        }
                    />
                ) : (
                    <>
                        {/* Error Banner */}
                        {error && (
                            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
                                <span>Failed to refresh qui data: {error.message}</span>
                                <button
                                    type="button"
                                    onClick={refetch}
                                    className="font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        {/* Multi-Domain Warning Banner */}
                        {quiTracker!.tracker_urls.length > 1 && (
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                                <p className="leading-relaxed">
                                    You probably only want to select 1 URL. Announce stats will be summed across all selected URLs.
                                </p>
                            </div>
                        )}

                        {/* Body Grid: Tracked Domains and Active Metrics */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Tracked Announce Domains Card */}
                            <div className="p-4 rounded-xl bg-slate-50/60 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                        Tracked Announce Domains
                                    </span>
                                    <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
                                        {quiTracker!.tracker_urls.length} active
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {quiTracker!.tracker_urls.map((url) => (
                                        <span
                                            key={url}
                                            className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-white dark:bg-slate-800 text-blue-800 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/60 shadow-2xs"
                                        >
                                            {url}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            {/* Ingested Metrics Card */}
                            <div className="p-4 rounded-xl bg-slate-50/60 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                        Synchronized Metrics
                                    </span>
                                    <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
                                        {quiTracker!.sync_metrics.length} selected
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {quiTracker!.sync_metrics.map((metric) => (
                                        <span
                                            key={metric}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                                metric === "seedsize"
                                                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/60"
                                                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 shadow-2xs"
                                            }`}
                                            title={METRIC_LABELS[metric]?.desc || metric}
                                        >
                                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                                            <span>{METRIC_LABELS[metric]?.label || metric}</span>
                                        </span>
                                    ))}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                    Ingests real-time client stats into tracker history during scheduled background syncs.
                                </p>
                            </div>
                        </div>
                    </>
                )}
            </SectionCard>

            <LinkQuiDrawer
                isOpen={isLinkModalOpen}
                onClose={() => setIsLinkModalOpen(false)}
                onSave={handleSave}
                onUnlink={isLinked ? handleUnlink : undefined}
                isAlreadyLinked={isLinked}
                initialUrls={quiTracker?.tracker_urls || []}
                initialMetrics={quiTracker?.sync_metrics || []}
                trackerName={trackerName}
                trackerUrl={trackerUrl}
            />
        </>
    );
}
