import { useSettings } from "../../context/SettingsContext";
import { useVersion } from "../../hooks/useVersion";
import type { SystemVersion } from "../../types/system";
import { formatTimestamp } from "../../utils/format";
import { formatCommit, formatVersion, sameVersion } from "../../utils/version";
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

// Whether a newer release is out. Shows nothing until the server reports the
// latest version (see SystemVersion.latest_version).
function UpdateStatus({ version }: { version: SystemVersion }) {
    const { settings } = useSettings();
    if (!version.latest_version) return null;

    const checkedNote = version.checked_at ? `Checked ${formatTimestamp(version.checked_at, settings.timeFormat)}` : undefined;

    if (sameVersion(version.latest_version, version.version)) {
        return (
            <StatusChip tone="ok" title={checkedNote}>
                Up to date
            </StatusChip>
        );
    }
    const label = `${formatVersion(version.latest_version)} available`;
    return version.release_url ? (
        <a href={version.release_url} target="_blank" rel="noreferrer" title={checkedNote} className="hover:opacity-80 transition-opacity">
            <StatusChip tone="warn">{label}</StatusChip>
        </a>
    ) : (
        <StatusChip tone="warn" title={checkedNote}>
            {label}
        </StatusChip>
    );
}
