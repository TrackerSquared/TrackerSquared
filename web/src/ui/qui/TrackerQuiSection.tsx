import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { quiErrorMessage } from "../../api/qui";
import { describeQuiGroup } from "../../utils/qui";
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
    // Called after the qui sync switch changes, so the page can refresh.
    onSourceChange?: () => void;
}

const METRIC_LABELS: Record<QuiSyncMetric, { label: string; desc: string }> = {
    seedsize: { label: "Seed Size", desc: "Active torrent bytes in client" },
    seeding: { label: "Seeding Count", desc: "Active torrent count in client" },
};

export function TrackerQuiSection({ trackerSlug, trackerName, onSourceChange }: TrackerQuiSectionProps) {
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

    const handleSave = async (data: { group_name: string; sync_metrics: QuiSyncMetric[] }) => {
        const result = await saveQui(data);
        if (result.success) {
            toast.success(`Linked ${trackerName || "this tracker"} to qui group ${data.group_name}.`);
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

    const isLinked = Boolean(quiTracker?.group_name);

    // qui's live numbers for the linked group, and whether it still exists.
    const groupsQuery = useQuery({ ...queries.qui.groups(), enabled: isLinked });
    const linkedGroup = isLinked && groupsQuery.data ? groupsQuery.data[quiTracker!.group_name] ?? null : undefined;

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
                                <span>Edit link</span>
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

                        {/* The linked group has gone from qui, e.g. renamed there */}
                        {linkedGroup === null && (
                            <Alert tone="warning">
                                qui no longer has a tracker group called “{quiTracker!.group_name}”, so syncing will fail. Edit the link to pick another.
                            </Alert>
                        )}

                        {/* Body Grid: Linked Group and Active Metrics */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Linked qui Group Card */}
                            <div className="p-4 rounded-xl bg-well border border-line space-y-2">
                                <span className="text-2xs font-bold text-fg-muted uppercase tracking-wider block">
                                    qui Tracker Group
                                </span>
                                <div className="pt-1 space-y-1">
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-raised text-accent-strong border border-accent-line shadow-2xs">
                                        {quiTracker!.group_name}
                                    </span>
                                    <p className={groupsQuery.error ? "text-xs text-danger-fg" : "text-xs font-mono text-fg-subtle"}>
                                        {groupsQuery.error
                                            ? quiErrorMessage(groupsQuery.error)
                                            : linkedGroup === undefined
                                            ? "Loading…"
                                            : linkedGroup === null
                                            ? "Not found in qui"
                                            : describeQuiGroup(linkedGroup)}
                                    </p>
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
                initialGroup={quiTracker?.group_name || ""}
                initialMetrics={quiTracker?.sync_metrics || []}
                trackerName={trackerName}
                trackerSlug={trackerSlug}
            />
        </>
    );
}
