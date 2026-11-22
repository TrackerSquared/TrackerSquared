import { queries } from "../../api/queries";
import { quiErrorMessage } from "../../api/qui";
import React, { useEffect, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { QuiSyncMetric } from "../../types/qui";
import { suggestQuiGroup } from "../../utils/trackerMatching";
import { describeQuiGroup, sortQuiGroups } from "../../utils/qui";
import { Drawer } from "../../components/common/Drawer";
import { CustomSelect, type CustomSelectOption } from "../../components/common/CustomSelect";
import { IntegrationLogo } from "../../components/ui/IntegrationLogo";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";

interface LinkQuiDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: { group_name: string; sync_metrics: QuiSyncMetric[] }) => Promise<void>;
    onUnlink?: () => Promise<void>;
    isAlreadyLinked: boolean;
    initialGroup?: string;
    initialMetrics?: QuiSyncMetric[];
    trackerName?: string;
    trackerSlug?: string;
}

const ALL_SYNC_METRICS: { key: QuiSyncMetric; label: string }[] = [
    { key: "seedsize", label: "Seed Size" },
    { key: "seeding", label: "Seeding Count" },
];

// Link a tracker to one of qui's tracker groups and choose which metrics to
// ingest. The drawer stays mounted so it can slide out; the content only
// mounts while open, so it starts from the saved link each time.
export function LinkQuiDrawer(props: LinkQuiDrawerProps) {
    return (
        <Drawer
            isOpen={props.isOpen}
            onClose={props.onClose}
            width="lg"
            title="Link qui"
            description={props.trackerName ?? "Choose the qui tracker group and metrics to ingest."}
            icon={<IntegrationLogo name="qui" size="md" />}
            iconTile={false}
        >
            {props.isOpen && <LinkQuiContent {...props} />}
        </Drawer>
    );
}

function LinkQuiContent({
    onClose,
    onSave,
    onUnlink,
    isAlreadyLinked,
    initialGroup = "",
    initialMetrics = [],
    trackerName,
    trackerSlug,
}: LinkQuiDrawerProps) {
    // qui's own list, which can change outside this app, so kept briefly.
    const groupsQuery = useQuery(queries.qui.groups());
    const groups = useMemo(() => sortQuiGroups(Object.values(groupsQuery.data ?? {})), [groupsQuery.data]);
    const isLoading = groupsQuery.isLoading;
    const [isSaving, setIsSaving] = useState(false);
    const [isUnlinking, setIsUnlinking] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [selectedGroup, setSelectedGroup] = useState<string>(isAlreadyLinked ? initialGroup : "");

    // Selected metrics - NO auto selecting by default
    const [selectedMetrics, setSelectedMetrics] = useState<Set<QuiSyncMetric>>(
        () => (isAlreadyLinked ? new Set(initialMetrics) : new Set())
    );

    // Lock background body scroll while modal is open
    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, []);

    // Once the groups are in, suggest the one that matches this tracker. Only
    // for a new link; an existing one keeps what was saved.
    const [seeded, setSeeded] = useState(false);
    if (!seeded && groupsQuery.data) {
        setSeeded(true);
        if (!isAlreadyLinked) {
            const suggestion = suggestQuiGroup(groups.map((g) => g.group), trackerName, trackerSlug);
            if (suggestion) setSelectedGroup(suggestion);
        }
    }

    // The saved group may have been renamed or removed in qui since.
    const savedGroupMissing = Boolean(
        groupsQuery.data && isAlreadyLinked && initialGroup && !groupsQuery.data[initialGroup]
    );

    const options = useMemo(() => {
        const list: CustomSelectOption[] = groups.map((g) => ({ value: g.group, label: g.group, meta: describeQuiGroup(g) }));
        if (savedGroupMissing) {
            list.unshift({ value: initialGroup, label: initialGroup, meta: "not found in qui" });
        }
        return list;
    }, [groups, savedGroupMissing, initialGroup]);

    const toggleMetric = (metric: QuiSyncMetric) => {
        setSelectedMetrics((prev) => {
            const next = new Set(prev);
            if (next.has(metric)) {
                next.delete(metric);
            } else {
                next.add(metric);
            }
            return next;
        });
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!selectedGroup) {
            setError("Please select a qui tracker group.");
            return;
        }

        if (selectedMetrics.size === 0) {
            setError("Please select at least one metric to synchronize.");
            return;
        }

        setIsSaving(true);
        try {
            await onSave({
                group_name: selectedGroup,
                sync_metrics: Array.from(selectedMetrics),
            });
            onClose();
        } catch (err) {
            console.error("Failed to save qui settings", err);
            setError(err instanceof Error ? err.message : "Failed to save qui settings");
        } finally {
            setIsSaving(false);
        }
    };

    const handleUnlink = async () => {
        if (!onUnlink) return;
        setIsUnlinking(true);
        setError(null);
        try {
            await onUnlink();
            onClose();
        } catch (err) {
            console.error("Failed to unlink qui", err);
            setError(err instanceof Error ? err.message : "Failed to unlink qui");
        } finally {
            setIsUnlinking(false);
        }
    };

    return (
        <>
                {/* Body Content */}
                <div className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-5">
                    {/* Error Banner */}
                    {error && (
                        <Alert tone="error" onDismiss={() => setError(null)}>
                            {error}
                        </Alert>
                    )}
                    {groupsQuery.error && (
                        <Alert tone="error">Couldn't load qui's tracker groups: {quiErrorMessage(groupsQuery.error)}</Alert>
                    )}

                    {/* Section 1: Tracker group from qui */}
                    <div className="space-y-2.5">
                        <label className="text-xs font-bold text-fg uppercase tracking-wider block">
                            1. Select qui Tracker Group
                        </label>

                        {isLoading ? (
                            <div className="h-10 bg-well rounded-xl border border-line-subtle animate-skeleton" />
                        ) : options.length > 0 ? (
                            <CustomSelect
                                value={selectedGroup}
                                onChange={setSelectedGroup}
                                options={options}
                                placeholder="Choose a tracker group"
                                aria-label="qui tracker group"
                                searchable
                                size="md"
                                className="w-full"
                            />
                        ) : !groupsQuery.error ? (
                            <p className="text-xs text-fg-muted">No tracker groups found in qui.</p>
                        ) : null}

                        {savedGroupMissing && selectedGroup === initialGroup && (
                            <Alert tone="warning">
                                qui no longer has a tracker group called “{initialGroup}”, so syncing will fail. Pick another group.
                            </Alert>
                        )}

                        <p className="text-2xs text-fg-muted">
                            Not listed? Create a tracker group for it in qui, then reopen this drawer.
                        </p>
                    </div>

                    {/* Section 2: Metrics to Synchronize */}
                    <div className="space-y-2.5 pt-3 border-t border-line-subtle">
                        <label className="text-xs font-bold text-fg uppercase tracking-wider block">
                            2. Metrics to Synchronize from qui
                        </label>
                        <p className="text-xs text-fg-muted">
                            Choose which metrics to ingest into Tracker Squared stats from your qBittorrent client.
                        </p>

                        <div className="space-y-2">
                            {ALL_SYNC_METRICS.map((metric) => {
                                const isChecked = selectedMetrics.has(metric.key);
                                return (
                                    <label
                                        key={metric.key}
                                        className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                            isChecked
                                                ? "bg-accent-soft/40 border-accent-line text-fg shadow-2xs font-semibold"
                                                : "bg-raised border-line-strong text-fg-muted hover:bg-muted"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() => toggleMetric(metric.key)}
                                            className="w-4 h-4 rounded text-accent-fg focus:ring-focus border-line-emphasis bg-raised cursor-pointer"
                                        />
                                        <span className="text-xs text-fg">{metric.label}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Footer Action Bar */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-line-subtle bg-well shrink-0">
                    <div>
                        {isAlreadyLinked && onUnlink && (
                            <Button
                                variant="danger"
                                busy={isUnlinking}
                                onClick={handleUnlink}
                                disabled={isUnlinking || isSaving}
                            >
                                Unlink qui
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <Button
                            onClick={onClose}
                        >
                            Cancel
                        </Button>

                        <Button
                            variant="primary"
                            busy={isSaving}
                            onClick={handleSave}
                            disabled={isSaving || !selectedGroup || selectedMetrics.size === 0}
                        >
                            {isAlreadyLinked ? "Update Link" : "Save Link"}
                        </Button>
                    </div>
                </div>
        </>
    );
}
