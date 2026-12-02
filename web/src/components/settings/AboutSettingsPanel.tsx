import { useEffect } from "react";
import { useUpdateNotice } from "../../hooks/useUpdateNotice";
import { useVersion } from "../../hooks/useVersion";
import type { SystemVersion } from "../../types/system";
import { formatCommit, formatVersion } from "../../utils/version";
import { BrandMark } from "../layout/BrandMark";
import { buttonClass } from "../ui/buttonStyles";
import { ChangelogCard } from "./ChangelogCard";
import { SectionCard } from "../ui/SectionCard";
import { StatusChip } from "../ui/StatusChip";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

const REPO_URL = "https://github.com/TrackerSquared/TrackerSquared";

const LINKS = [
    { label: "Source code", href: REPO_URL },
    { label: "Changelog", href: `${REPO_URL}/blob/main/CHANGELOG.md` },
    { label: "Report an issue", href: `${REPO_URL}/issues/new` },
];

export function AboutSettingsPanel() {
    const { version, isLoading, error } = useVersion();
    const { pending, markSeen } = useUpdateNotice();

    // Opening About counts as seeing the update, so the dots go until the next release.
    useEffect(() => {
        if (pending) markSeen();
    }, [pending, markSeen]);

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="About" />

            <SectionCard title="Tracker Squared" icon={<BrandMark size="sm" />} subtitle="Self-hosted stats and automations for private trackers">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        {isLoading ? (
                            <div className="space-y-1.5">
                                <div className="h-5 w-20 bg-track rounded animate-skeleton" />
                                <div className="h-3 w-28 bg-track rounded animate-skeleton" />
                            </div>
                        ) : error ? (
                            <p className="text-sm text-fg-muted">Couldn't load the version.</p>
                        ) : (
                            <>
                                <div className="flex items-center gap-2">
                                    <span className="text-lg font-black tracking-tight text-fg">
                                        {formatVersion(version?.version)}
                                    </span>
                                    {version && <UpdateStatus version={version} />}
                                </div>
                                <p className="text-2xs text-fg-muted">{formatCommit(version?.commit)}</p>
                            </>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {LINKS.map((link) => (
                            <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                                {link.label}
                            </a>
                        ))}
                    </div>
                </div>
            </SectionCard>

            <ChangelogCard version={version} />
        </div>
    );
}

// Whether a newer release is out, as the server decided. Shows nothing when
// it can't say (see SystemVersion.update_available).
function UpdateStatus({ version }: { version: SystemVersion }) {
    if (version.update_available === false) {
        return <StatusChip tone="ok">Up to date</StatusChip>;
    }
    if (version.update_available !== true || !version.latest_version) return null;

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
