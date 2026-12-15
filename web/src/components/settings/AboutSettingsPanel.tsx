import { useEffect, type ReactNode } from "react";
import { useCheckVersion } from "../../hooks/useCheckVersion";
import { useNow } from "../../hooks/useNow";
import { useUpdateNotice } from "../../hooks/useUpdateNotice";
import { useVersion } from "../../hooks/useVersion";
import type { SystemVersion } from "../../types/system";
import { formatRelativeTime } from "../../utils/format";
import { formatCommit, formatVersion } from "../../utils/version";
import { BrandMark } from "../layout/BrandMark";
import { Button } from "../ui/Button";
import { iconButtonClass } from "../ui/buttonStyles";
import { RefreshIcon } from "../ui/icons";
import { ChangelogCard } from "./ChangelogCard";
import { SectionCard } from "../ui/SectionCard";
import { StatusChip } from "../ui/StatusChip";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

const REPO_URL = "https://github.com/TrackerSquared/TrackerSquared";


export function AboutSettingsPanel() {
    const { version, isLoading, error } = useVersion();
    const { pending, markSeen } = useUpdateNotice();
    const { check, isChecking, checkedAt, error: checkError } = useCheckVersion();

    // Opening About counts as seeing the update, so the dots go until the next release.
    useEffect(() => {
        if (pending) markSeen();
    }, [pending, markSeen]);

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="About" />

            <SectionCard
                title="Tracker Squared"
                icon={<BrandMark size="sm" />}
                subtitle="Self-hosted stats and automations for private trackers"
                actions={
                    <a
                        href={REPO_URL}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Source code on GitHub"
                        title="Source code on GitHub"
                        className={iconButtonClass("ghost", "sm")}
                    >
                        <CodeIcon />
                    </a>
                }
            >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0">
                        {isLoading ? (
                            <div className="space-y-1.5">
                                <div className="h-5 w-20 bg-track rounded animate-skeleton" />
                                <div className="h-3 w-28 bg-track rounded animate-skeleton" />
                            </div>
                        ) : error ? (
                            <p className="text-sm text-fg-muted">Couldn't load the version.</p>
                        ) : (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-lg font-black tracking-tight text-fg">
                                        {formatVersion(version?.version)}
                                    </span>
                                    {version && <UpdateStatus version={version} />}
                                </div>
                                <p className="text-2xs text-fg-muted">{formatCommit(version?.commit)}</p>
                            </>
                        )}
                    </div>
                    <div className="flex flex-col items-start sm:items-end gap-1">
                        <Button
                            variant="secondary"
                            size="sm"
                            icon={<RefreshIcon className={isChecking ? "animate-spin" : undefined} />}
                            onClick={() => void check()}
                            aria-busy={isChecking || undefined}
                        >
                            {isChecking ? "Checking…" : "Check for updates"}
                        </Button>
                        <CheckResult isChecking={isChecking} checkedAt={checkedAt} error={checkError} />
                    </div>
                </div>
            </SectionCard>

            <ChangelogCard version={version} />
        </div>
    );
}

// The outcome of the last check from this page, under the button. A live
// region, so screen readers hear it too. The time ticks on while the page is open.
function CheckResult({ isChecking, checkedAt, error }: { isChecking: boolean; checkedAt: number | null; error: string | null }) {
    useNow(30_000);
    let text: ReactNode = null;
    if (isChecking) text = <span className="text-fg-muted">Asking GitHub…</span>;
    else if (error) text = <span className="text-danger-fg">{error}</span>;
    else if (checkedAt) text = <span className="text-fg-muted">Checked {formatRelativeTime(new Date(checkedAt)).toLowerCase()}</span>;
    return (
        <p role="status" className="text-2xs font-medium min-h-4">
            {text}
        </p>
    );
}

// Whether a newer release is out, as the server decided. When it can't say
// (a dev or prerelease build, see SystemVersion.update_available), it shows the
// latest release if one has been checked, so a manual check visibly did something.
function UpdateStatus({ version }: { version: SystemVersion }) {
    if (version.update_available === false) {
        return <StatusChip tone="ok">Up to date</StatusChip>;
    }
    if (!version.latest_version) return null;
    if (version.update_available !== true) {
        return <StatusChip tone="neutral">Latest {formatVersion(version.latest_version)}</StatusChip>;
    }

    return (
        <a
            href={`${REPO_URL}/releases/tag/${encodeURIComponent(version.latest_version)}`}
            target="_blank"
            rel="noreferrer"
            title="See the release on GitHub"
            className="hover:opacity-80 transition-opacity"
        >
            <StatusChip tone="warn">{formatVersion(version.latest_version)} available</StatusChip>
        </a>
    );
}

// Angle brackets: the source code. Only used here.
function CodeIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
        </svg>
    );
}
