import { useState } from "react";
import { useTrackerSources } from "../../hooks/useTrackerSources";
import { useTrackerQui } from "../../hooks/useTrackerQui";
import { useToast } from "../../context/ToastContext";
import { LinkQuiDrawer } from "./LinkQuiDrawer";
import type { QuiSyncMetric } from "../../types/qui";
import { IntegrationLogo } from "../../components/ui/IntegrationLogo";
import { SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard";
import { Button } from "../../components/ui/Button";
import { PencilIcon, PlusIcon } from "../../components/ui/icons";
import { SourceSwitch } from "../tracker-settings/SourceSwitch";
import { RefreshButton } from "../../components/common/RefreshButton";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { Alert } from "../../components/ui/Alert";

interface TrackerQuiSectionProps {
    trackerSlug: string;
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

export function TrackerQuiSection({ trackerSlug, trackerName, trackerUrl, onSourceChange }: TrackerQuiSectionProps) {
    const {
        quiTracker,
        isLoading,
        error,
        saveQui,
        unlinkQui,
        refetch,
    } = useTrackerQui(trackerSlug);
    const toast = useToast();

    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);

    // The qui sync source, switched on and off from this widget's header.
    const sourcesQuery = useTrackerSources(trackerSlug);
    const quiSource = sourcesQuery.data?.find((s) => s.source === "qui") ?? null;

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
                                trackerSlug={trackerSlug}
                                name="qui"
                                source={quiSource}
                                size="sm"
                                onChanged={async () => {
                                    // The change cleared the cached sources; wait for the reload.
                                    await sourcesQuery.refetch();
                                    onSourceChange?.();
                                }}
                            />
                            <Button onClick={() => setIsLinkModalOpen(true)}>
                                <PencilIcon />
                                <span>Manage Domains & Metrics</span>
                            </Button>
                            <RefreshButton onClick={refetch} busy={isLoading} what="qui settings" />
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
                            <Button variant="primary" onClick={() => setIsLinkModalOpen(true)}>
                                <PlusIcon />
                                <span>Link qui</span>
                            </Button>
                        }
                    />
                ) : (
                    <>
                        {/* Error Banner */}
                        {error && (
                            <ErrorBanner message={`Failed to refresh qui data: ${error.message}`} onAction={refetch} />
                        )}

                        {/* Multi-Domain Warning Banner */}
                        {quiTracker!.tracker_urls.length > 1 && (
                            <Alert tone="warning">
                                You probably only want to select 1 URL. Announce stats will be summed across all selected URLs.
                            </Alert>
                        )}

                        {/* Body Grid: Tracked Domains and Active Metrics */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Tracked Announce Domains Card */}
                            <div className="p-4 rounded-xl bg-well border border-line space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-2xs font-bold text-fg-muted uppercase tracking-wider">
                                        Tracked Announce Domains
                                    </span>
                                    <span className="text-xs font-mono text-fg-subtle">
                                        {quiTracker!.tracker_urls.length} active
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {quiTracker!.tracker_urls.map((url) => (
                                        <span
                                            key={url}
                                            className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-raised text-accent-strong border border-accent-line shadow-2xs"
                                        >
                                            {url}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            {/* Ingested Metrics Card */}
                            <div className="p-4 rounded-xl bg-well border border-line space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-2xs font-bold text-fg-muted uppercase tracking-wider">
                                        Synchronized Metrics
                                    </span>
                                    <span className="text-xs font-mono text-fg-subtle">
                                        {quiTracker!.sync_metrics.length} selected
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {quiTracker!.sync_metrics.map((metric) => (
                                        <span
                                            key={metric}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                                metric === "seedsize"
                                                    ? "bg-accent-soft text-accent-strong border-accent-line"
                                                    : "bg-raised text-fg-secondary border-line-strong shadow-2xs"
                                            }`}
                                            title={METRIC_LABELS[metric]?.desc || metric}
                                        >
                                            <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                                            <span>{METRIC_LABELS[metric]?.label || metric}</span>
                                        </span>
                                    ))}
                                </div>
                                <p className="text-2xs text-fg-muted pt-0.5">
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
