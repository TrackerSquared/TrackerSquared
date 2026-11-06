import { useMemo } from "react";
import type { DefinitionDTO } from "../../../types/tracker";
import { SOURCE_LABELS } from "../../../utils/sources";
import { RangePills, type RangePillOption } from "../../common/RangePills";
import { SearchBox } from "../../pathways/FilterControls";
import { Button } from "../../ui/Button";
import { ChevronRightIcon } from "../../ui/icons";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../ui/SectionCard";
import { TrackerAvatar } from "../../ui/TrackerAvatar";

export type DefinitionFilter = "in_use" | "all";

const FILTERS: RangePillOption<DefinitionFilter>[] = [
    { value: "in_use", label: "In use", title: "Definitions one of your trackers uses" },
    { value: "all", label: "All", title: "Every definition on the server" },
];

interface DefinitionListProps {
    definitions: DefinitionDTO[];
    isLoading: boolean;
    // Slugs of definitions that one of the user's trackers uses.
    inUse: Set<string>;
    hasUserscript: (slug: string) => boolean;
    filter: DefinitionFilter;
    onFilterChange: (filter: DefinitionFilter) => void;
    search: string;
    onSearchChange: (search: string) => void;
    iconKey: number;
    onOpen: (def: DefinitionDTO) => void;
}

// Where a definition's data comes from: scrape steps mean the API, a
// userscript on the server means the userscript, and neither means it's
// entered by hand.
function dataSources(def: DefinitionDTO, hasUserscript: boolean): string {
    const hasRequest = (def.steps?.length ?? 0) > 0 || Boolean(def.request?.path || Object.keys(def.request?.headers ?? {}).length > 0);
    const sources = [hasRequest && SOURCE_LABELS.api, hasUserscript && SOURCE_LABELS.userscript].filter(Boolean);
    return sources.length > 0 ? sources.join(" · ") : "Manual entry";
}

function matches(def: DefinitionDTO, query: string): boolean {
    return (
        def.slug.includes(query) ||
        Boolean(def.abbr?.toLowerCase().includes(query)) ||
        Boolean(def.name?.toLowerCase().includes(query)) ||
        Boolean(def.default_urls?.some((u) => u.toLowerCase().includes(query)))
    );
}

// The definitions as rows, in-use first. A row opens the editor.
export function DefinitionList({
    definitions,
    isLoading,
    inUse,
    hasUserscript,
    filter,
    onFilterChange,
    search,
    onSearchChange,
    iconKey,
    onOpen,
}: DefinitionListProps) {
    const shown = useMemo(() => {
        const query = search.trim().toLowerCase();
        return definitions
            .filter((d) => (filter === "all" || inUse.has(d.slug)) && (!query || matches(d, query)))
            .sort((a, b) => Number(inUse.has(b.slug)) - Number(inUse.has(a.slug)) || (a.name || a.slug).localeCompare(b.name || b.slug));
    }, [definitions, filter, inUse, search]);

    return (
        <SectionCard
            title="Definitions"
            badge={!isLoading && <CountBadge count={shown.length} noun="definition" />}
            actions={<RangePills presets={FILTERS} value={filter} onChange={onFilterChange} />}
        >
            <SearchBox value={search} onChange={onSearchChange} placeholder="Search name, abbreviation or domain..." />

            {isLoading ? (
                <SectionSkeleton />
            ) : shown.length === 0 ? (
                <SectionEmpty
                    message={
                        search
                            ? `No definitions match "${search}".`
                            : filter === "in_use"
                              ? "None of your trackers use a definition yet."
                              : "No definitions yet."
                    }
                    action={
                        search ? (
                            <Button size="sm" onClick={() => onSearchChange("")}>Clear search</Button>
                        ) : filter === "in_use" && definitions.length > 0 ? (
                            <Button size="sm" onClick={() => onFilterChange("all")}>Show all</Button>
                        ) : undefined
                    }
                />
            ) : (
                <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {shown.map((def) => {
                        const urls = def.default_urls ?? [];
                        return (
                            <li key={def.slug}>
                                <button
                                    type="button"
                                    onClick={() => onOpen(def)}
                                    className="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                                >
                                    <TrackerAvatar slug={def.slug} label={def.abbr} name={def.name} size="xs" iconKey={iconKey} />
                                    <span className="flex-1 min-w-0">
                                        <span className="flex items-center gap-2 min-w-0">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{def.name || def.slug}</span>
                                            {urls.length > 0 && (
                                                <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500 truncate" title={urls.join(", ")}>
                                                    {urls.join(" · ")}
                                                </span>
                                            )}
                                        </span>
                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            {dataSources(def, hasUserscript(def.slug))}
                                        </span>
                                    </span>
                                    {inUse.has(def.slug) && (
                                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">In use</span>
                                    )}
                                    <ChevronRightIcon className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" strokeWidth={2} />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </SectionCard>
    );
}
