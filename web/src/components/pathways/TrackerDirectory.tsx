import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { CustomSelect } from "../common/CustomSelect";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { usePathwayLinks, usePathwayTrackers } from "../../hooks/usePathways";
import {
    DEFAULT_DIRECTORY_FILTERS,
    applyDirectoryFiltersToParams,
    collectCountries,
    collectTypes,
    directoryFiltersFromParams,
    filterDirectory,
    type DirectoryFilters,
    type LinksFilter,
    type MembershipFilter,
} from "../../utils/pathwayDirectory";
import { PathwayTrackerTable } from "./PathwayTrackerTable";
import { FilterToggle, SearchBox } from "./FilterControls";

// Every tracker in the dataset, with filters kept in the URL.
export function TrackerDirectory() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { trackers, isLoading, error, refetch } = usePathwayTrackers();
    const links = usePathwayLinks();

    const filters = useMemo(() => directoryFiltersFromParams(searchParams), [searchParams]);
    const setFilters = (patch: Partial<DirectoryFilters>) =>
        setSearchParams((prev) => applyDirectoryFiltersToParams(prev, { ...directoryFiltersFromParams(prev), ...patch }), { replace: true });

    const types = useMemo(() => collectTypes(trackers), [trackers]);
    const countries = useMemo(() => collectCountries(trackers), [trackers]);
    const shown = useMemo(() => filterDirectory(trackers, filters), [trackers, filters]);
    const isFiltered = applyDirectoryFiltersToParams(new URLSearchParams(), filters).toString() !== "";

    return (
        <SectionCard
            title="All trackers"
            badge={<CountBadge count={shown.length} noun="tracker" />}
            subtitle="Every tracker in the dataset, with how many official invite routes lead in and out"
        >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="sm:col-span-2 lg:col-span-2">
                    <SearchBox value={filters.query} onChange={(query) => setFilters({ query })} placeholder="Search name, abbreviation or description..." />
                </div>
                <CustomSelect
                    value={filters.type}
                    onChange={(type) => setFilters({ type })}
                    options={[
                        { value: "all", label: "All types" },
                        ...types.map((t) => ({ value: t.value, label: t.value, meta: t.count })),
                    ]}
                    highlighted={filters.type !== "all"}
                    searchable
                    size="toolbar"
                    className="w-full"
                    aria-label="Type"
                />
                <CustomSelect
                    value={filters.country}
                    onChange={(country) => setFilters({ country })}
                    options={[
                        { value: "all", label: "All countries" },
                        { value: "none", label: "No country listed" },
                        ...countries.map((c) => ({ value: c.value, label: c.value, meta: c.count })),
                    ]}
                    highlighted={filters.country !== "all"}
                    searchable
                    size="toolbar"
                    className="w-full"
                    aria-label="Country"
                />
                <CustomSelect<MembershipFilter>
                    value={filters.membership}
                    onChange={(membership) => setFilters({ membership })}
                    options={[
                        { value: "all", label: "Members and not" },
                        { value: "member", label: "Trackers I'm in" },
                        { value: "not_member", label: "Trackers I'm not in" },
                    ]}
                    highlighted={filters.membership !== "all"}
                    size="toolbar"
                    className="w-full"
                    aria-label="Membership"
                />
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <CustomSelect<LinksFilter>
                    value={filters.links}
                    onChange={(value) => setFilters({ links: value })}
                    options={[
                        { value: "all", label: "Any routes" },
                        { value: "reachable", label: "Has invites in" },
                        { value: "recruits", label: "Recruits others" },
                    ]}
                    highlighted={filters.links !== "all"}
                    size="sm"
                    aria-label="Routes"
                />
                <FilterToggle
                    pressed={filters.inviteForums}
                    onChange={(inviteForums) => setFilters({ inviteForums })}
                    title="Trackers where your current class has invite forum access"
                >
                    I have invite forum access
                </FilterToggle>
                {isFiltered && (
                    <button
                        type="button"
                        onClick={() => setSearchParams((prev) => applyDirectoryFiltersToParams(prev, DEFAULT_DIRECTORY_FILTERS), { replace: true })}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer px-2"
                    >
                        Clear filters
                    </button>
                )}
            </div>

            {error && trackers.length === 0 ? (
                <SectionEmpty
                    message="Couldn't load the tracker directory."
                    action={
                        <button type="button" onClick={() => refetch(true)} className={SECONDARY_BUTTON_CLASS}>
                            Try again
                        </button>
                    }
                />
            ) : isLoading ? (
                <div className="space-y-2">
                    <SectionSkeleton />
                    <SectionSkeleton />
                    <SectionSkeleton />
                </div>
            ) : shown.length === 0 ? (
                <SectionEmpty message="No trackers match these filters." />
            ) : (
                <PathwayTrackerTable
                    trackers={shown}
                    links={links}
                    stats={[
                        { label: "Recruits", value: (t) => t.num_routes_out },
                        { label: "Recruited by", value: (t) => t.num_routes_in },
                    ]}
                />
            )}
        </SectionCard>
    );
}
