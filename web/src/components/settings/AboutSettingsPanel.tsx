import { useSettings } from "../../context/SettingsContext";
import { useVersion } from "../../hooks/useVersion";
import type { ChangelogEntry, SystemVersion } from "../../types/system";
import { formatTimestamp } from "../../utils/format";
import { formatCommit, formatVersion } from "../../utils/version";
import { buttonClass } from "../ui/buttonStyles";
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

    // TODO(backend): load these from GET /api/changelog once it exists.
    const changelog: ChangelogEntry[] | undefined = undefined;

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="About" />

            <SectionCard title="Tracker Squared" subtitle="Self-hosted stats and automations for private trackers">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        {isLoading ? (
                            <div className="space-y-1.5">
                                <div className="h-5 w-20 bg-slate-200 dark:bg-slate-800 rounded animate-skeleton" />
                                <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded animate-skeleton" />
                            </div>
                        ) : error ? (
                            <p className="text-sm text-slate-500 dark:text-slate-400">Couldn't load the version.</p>
                        ) : (
                            <>
                                <div className="flex items-center gap-2">
                                    <span className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                                        {formatVersion(version?.version)}
                                    </span>
                                    {version && <UpdateStatus version={version} />}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatCommit(version?.commit)}</p>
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

            <WhatsNew entries={changelog} />
        </div>
    );
}

// Whether a newer release is out. Shows nothing until the server reports the
// latest version (see SystemVersion.latest_version).
function UpdateStatus({ version }: { version: SystemVersion }) {
    const { settings } = useSettings();
    if (!version.latest_version) return null;

    const checkedNote = version.checked_at ? `Checked ${formatTimestamp(version.checked_at, settings.timeFormat)}` : undefined;

    if (version.latest_version === version.version) {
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

// Recent releases from the changelog. Shows nothing until the server serves
// it (see ChangelogEntry).
function WhatsNew({ entries }: { entries?: ChangelogEntry[] }) {
    if (!entries || entries.length === 0) return null;
    return (
        <SectionCard title="What's new">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.slice(0, 3).map((entry) => (
                    <div key={entry.version} className="py-4 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-baseline gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{formatVersion(entry.version)}</span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">{entry.date}</span>
                        </div>
                        {Object.entries(entry.sections).map(([heading, items]) => (
                            <div key={heading}>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{heading}</p>
                                <ul className="mt-1 list-disc pl-4 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                                    {items.map((item, i) => (
                                        <li key={i}>{item}</li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </SectionCard>
    );
}
