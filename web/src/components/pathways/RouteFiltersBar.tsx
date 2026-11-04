import { useMemo } from "react";
import { CustomSelect } from "../common/CustomSelect";
import { FilterPopover } from "../common/FilterPopover";
import { Switch } from "../common/Switch";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { ExcludableKey, PathwayTracker, RouteFilters } from "../../types/pathways";
import { EXCLUDE_LABELS, countActiveFilters } from "../../utils/pathwayFilters";
import { FilterToggle } from "./FilterControls";
import { PathwayAvatar } from "./PathwayAvatar";

// The requirement types offered as things to avoid. The backend accepts a few
// more, but these are the ones people choose a route around.
const AVOIDABLE: { key: ExcludableKey; description: string }[] = [
    { key: "uploads", description: "Invites that ask for torrents you've uploaded" },
    { key: "upload", description: "Invites that ask for an amount uploaded" },
    { key: "seedsize", description: "Invites that ask for a seed size" },
    { key: "seeding", description: "Invites that ask for a number of torrents seeding" },
    { key: "bonus_points", description: "Invites that ask for bonus points" },
    { key: "manual", description: "Things you'd check yourself, like screenshots or interviews" },
];

function avoidSummary(exclude: ExcludableKey[]): string {
    if (exclude.length === 0) return "None";
    if (exclude.length === 1) return EXCLUDE_LABELS[exclude[0]];
    return `${exclude.length} selected`;
}

interface RouteFiltersBarProps {
    filters: RouteFilters;
    onChange: (filters: RouteFilters) => void;
    onClear: () => void;
    trackers: PathwayTracker[];
    links: PathwayLinks;
}

// The route search filters, in one row above the results.
export function RouteFiltersBar({ filters, onChange, onClear, trackers, links }: RouteFiltersBarProps) {
    const setExcluded = (key: ExcludableKey, on: boolean) =>
        onChange({ ...filters, exclude: on ? [...filters.exclude, key] : filters.exclude.filter((k) => k !== key) });

    const avoidOptions = useMemo(
        () =>
            trackers
                .filter((t) => !filters.avoid.includes(t.name))
                .map((t) => ({
                    value: t.name,
                    label: t.name,
                    description: t.info.abbr !== t.name ? t.info.abbr : undefined,
                    icon: <PathwayAvatar name={t.name} abbr={t.info.abbr} links={links} size="2xs" />,
                })),
        [trackers, filters.avoid, links]
    );

    return (
        <div className="flex flex-wrap items-center gap-2">
            <FilterPopover
                prefix="Avoid:"
                summary={avoidSummary(filters.exclude)}
                active={filters.exclude.length > 0}
                heading="Avoid invites that need"
                onReset={() => onChange({ ...filters, exclude: [] })}
            >
                {AVOIDABLE.map(({ key, description }) => (
                    <div key={key} className="px-3 py-1.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{EXCLUDE_LABELS[key]}</div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500">{description}</div>
                        </div>
                        <Switch
                            checked={filters.exclude.includes(key)}
                            onChange={(on) => setExcluded(key, on)}
                            aria-label={`Avoid ${EXCLUDE_LABELS[key].toLowerCase()}`}
                            size="sm"
                        />
                    </div>
                ))}
            </FilterPopover>

            <FilterToggle
                pressed={filters.inviteForumsOnly}
                onChange={(inviteForumsOnly) => onChange({ ...filters, inviteForumsOnly })}
                title="Only start from trackers where your current class can see the invite forums"
            >
                Invite forum access
            </FilterToggle>
            <FilterToggle
                pressed={filters.activeOnly}
                onChange={(activeOnly) => onChange({ ...filters, activeOnly })}
                title="Skip threads marked closed, limited or unknown"
            >
                Open threads only
            </FilterToggle>

            <CustomSelect
                value=""
                onChange={(name) => name && onChange({ ...filters, avoid: [...filters.avoid, name] })}
                options={avoidOptions}
                placeholder="Don't go through..."
                searchable
                searchPlaceholder="Search trackers..."
                size="sm"
                aria-label="Add a tracker not to go through"
            />
            {filters.avoid.map((name) => (
                <span
                    key={name}
                    className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
                >
                    {name}
                    <button
                        type="button"
                        onClick={() => onChange({ ...filters, avoid: filters.avoid.filter((n) => n !== name) })}
                        aria-label={`Allow routes through ${name} again`}
                        className="p-0.5 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer"
                    >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </span>
            ))}

            {countActiveFilters(filters) > 0 && (
                <button type="button" onClick={onClear} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer px-1">
                    Clear filters
                </button>
            )}
        </div>
    );
}
