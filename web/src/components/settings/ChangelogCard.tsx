import { useState, type ReactNode } from "react";
import { useChangelog } from "../../hooks/useChangelog";
import type { ChangelogItem, SystemVersion } from "../../types/system";
import { collapsedRows, tagChangelog, type ChangelogRow, type ChangelogTag } from "../../utils/changelog";
import { formatVersion } from "../../utils/version";
import { buttonClass } from "../ui/buttonStyles";
import { SectionCard } from "../ui/SectionCard";
import { StatusChip, type StatusTone } from "../ui/StatusChip";

// Releases shown before "Show all", not counting Unreleased or the running
// version when it's older.
const RECENT_RELEASES = 3;

const TAGS: Record<ChangelogTag, { label: string; tone: StatusTone }> = {
    unreleased: { label: "Unreleased", tone: "neutral" },
    current: { label: "Your version", tone: "ok" },
    latest: { label: "Latest", tone: "accent" },
};

const BREAKING = "**Breaking:**";

export function ChangelogCard({ version }: { version: SystemVersion | null }) {
    const { entries, isLoading, error } = useChangelog();
    const [showAll, setShowAll] = useState(false);

    if (isLoading) {
        return (
            <SectionCard title="What's new">
                <div className="space-y-2">
                    <div className="h-4 w-24 bg-track rounded animate-skeleton" />
                    <div className="h-3 w-3/4 bg-track rounded animate-skeleton" />
                    <div className="h-3 w-1/2 bg-track rounded animate-skeleton" />
                </div>
            </SectionCard>
        );
    }
    if (error) {
        return (
            <SectionCard title="What's new">
                <p className="text-sm text-fg-muted">Couldn't load the changelog.</p>
            </SectionCard>
        );
    }

    const rows = tagChangelog(entries ?? [], version?.version, version?.latest_version);
    if (rows.length === 0) return null;

    const shown = showAll ? rows : collapsedRows(rows, RECENT_RELEASES);
    const hidden = rows.length - shown.length;

    return (
        <SectionCard title="What's new">
            <div className="divide-y divide-line-subtle">
                {shown.map((row) => (
                    <Release key={row.entry.version} row={row} />
                ))}
            </div>
            {(hidden > 0 || showAll) && (
                <div className="mt-4 flex justify-center">
                    <button type="button" onClick={() => setShowAll((v) => !v)} className={buttonClass("ghost", "sm")}>
                        {showAll ? "Show fewer releases" : `Show all releases (${hidden} more)`}
                    </button>
                </div>
            )}
        </SectionCard>
    );
}

function Release({ row }: { row: ChangelogRow }) {
    const { entry, tags } = row;
    const title = <span className="text-sm font-bold text-fg">{formatVersion(entry.version)}</span>;

    return (
        <div className="py-4 first:pt-0 last:pb-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                {entry.url ? (
                    <a href={entry.url} target="_blank" rel="noreferrer" className="hover:underline" title="Compare on GitHub">
                        {title}
                    </a>
                ) : (
                    title
                )}
                {entry.date && <span className="text-2xs text-fg-subtle">{entry.date}</span>}
                {tags.map((tag) => (
                    <StatusChip key={tag} tone={TAGS[tag].tone}>
                        {TAGS[tag].label}
                    </StatusChip>
                ))}
            </div>
            {entry.notes.map((note, i) => (
                <p key={i} className="text-xs text-fg-secondary">
                    {renderInline(note)}
                </p>
            ))}
            {entry.sections.map((section, i) =>
                section.items.length === 0 ? null : (
                    <div key={i}>
                        {section.heading && (
                            <p className="text-3xs font-semibold uppercase tracking-wider text-fg-subtle">{section.heading}</p>
                        )}
                        <Items items={section.items} />
                    </div>
                ),
            )}
        </div>
    );
}

function Items({ items, nested = false }: { items: ChangelogItem[]; nested?: boolean }) {
    return (
        <ul className={`${nested ? "mt-0.5" : "mt-1"} list-disc pl-4 space-y-0.5 text-xs text-fg-secondary marker:text-fg-subtle`}>
            {items.map((item, i) => (
                <li key={i}>
                    <ItemText text={item.text} />
                    {item.children.length > 0 && <Items items={item.children} nested />}
                </li>
            ))}
        </ul>
    );
}

// Breaking changes get their own label so they stand out in a list.
function ItemText({ text }: { text: string }) {
    if (!text.startsWith(BREAKING)) return <>{renderInline(text)}</>;
    return (
        <>
            <span className="font-bold text-danger-fg">Breaking:</span> {renderInline(text.slice(BREAKING.length).trimStart())}
        </>
    );
}

// The inline markdown the changelog uses: **bold** and `code`. Everything else
// is shown as written. Builds elements, never HTML, so text can't inject markup.
function renderInline(text: string): ReactNode[] {
    return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
                <strong key={i} className="font-semibold text-fg">
                    {part.slice(2, -2)}
                </strong>
            );
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
                <code key={i} className="font-mono text-2xs px-1 py-px rounded bg-muted text-fg">
                    {part.slice(1, -1)}
                </code>
            );
        }
        return part;
    });
}
