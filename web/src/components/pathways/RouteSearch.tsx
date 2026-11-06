import { usePreviousDataDim } from "../../hooks/usePreviousDataDim";
import { Link, useSearchParams } from "react-router-dom";
import { isAxiosError, getApiErrorMessage } from "../../api/client";
import { useJoinableNow, usePathwayLinks, usePathwayTrackers, useRoutesTo } from "../../hooks/usePathways";
import { usePathwayFilters } from "../../hooks/usePathwayFilters";
import { describeRouteFilters } from "../../utils/pathwayFilters";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { SectionSkeleton } from "../ui/SectionCard";
import { ErrorBanner } from "../ui/ErrorBanner";
import { NoticeCard } from "../ui/NoticeCard";
import { DestinationPicker } from "./DestinationPicker";
import { RouteCard } from "./RouteCard";
import { RouteFiltersBar } from "./RouteFiltersBar";
import { buttonClass } from "../ui/buttonStyles";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

// "Find a route": pick a destination, see the best route from each tracker
// you're in, cheapest first.
export function RouteSearch() {
    const [searchParams, setSearchParams] = useSearchParams();
    const to = searchParams.get("to") || null;
    // The tracker of yours to show the route from, e.g. from Joinable now.
    const from = searchParams.get("from") || null;
    const { filters, setFilters, clearFilters } = usePathwayFilters();
    const { trackers, byName, isLoading: isDirectoryLoading } = usePathwayTrackers();
    const links = usePathwayLinks();
    const destination = to ? byName.get(to) : undefined;

    // The backend says whether the destination exists (404) and whether you're
    // already in it (409).
    const { routes, isLoading, isPlaceholderData, error, refetch } = useRoutesTo(to, filters);
    const previousDataDim = usePreviousDataDim(isPlaceholderData);
    const errorStatus = isAxiosError(error) ? error.response?.status : undefined;
    const joinableCount = useJoinableNow({ activeOnly: filters.activeOnly, inviteForumsOnly: filters.inviteForumsOnly }, !to).ready.length;

    const setDestination = (name: string) =>
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (name) next.set("to", name);
            else next.delete("to");
            // `from` picked a route to the old destination.
            next.delete("from");
            return next;
        });

    const activeFilters = describeRouteFilters(filters);
    const isBadFilter = errorStatus === 400;

    return (
        <div className="space-y-4">
            <Card className="p-4 sm:p-5 space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Where do you want to go?</label>
                <DestinationPicker
                    value={to ?? ""}
                    onChange={setDestination}
                    trackers={trackers}
                    links={links}
                    disabled={isDirectoryLoading && trackers.length === 0}
                />
            </Card>

            <RouteFiltersBar filters={filters} onChange={setFilters} onClear={clearFilters} trackers={trackers} links={links} />

            {!to ? (
                <NoticeCard title="Pick a tracker to see how to get there">
                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                        Routes use your real progress on every tracker you're in, so a tracker you're further along on can beat one with an easier
                        invite thread.
                    </p>
                    {joinableCount > 0 && (
                        <Link to="/pathways/joinable" className={buttonClass("secondary")}>
                            You can apply to {joinableCount} {joinableCount === 1 ? "tracker" : "trackers"} right now
                        </Link>
                    )}
                </NoticeCard>
            ) : errorStatus === 404 ? (
                <NoticeCard title={`${to} isn't in the pathways data`}>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Pick a tracker from the list instead.</p>
                </NoticeCard>
            ) : errorStatus === 409 ? (
                <NoticeCard title={`You're already in ${to}`}>
                    <Link to={pathwayTrackerPath(to)} className={buttonClass("secondary")}>
                        See where {to} recruits to
                    </Link>
                </NoticeCard>
            ) : error && (isPlaceholderData || routes.length === 0) ? (
                <ErrorBanner
                    message={
                        isBadFilter
                            ? `The server didn't accept these filters (${activeFilters.join(", ")}): ${getApiErrorMessage(error)}`
                            : `Couldn't find routes: ${getApiErrorMessage(error)}`
                    }
                    actionLabel={isBadFilter ? "Clear filters" : "Try again"}
                    onAction={isBadFilter ? clearFilters : () => refetch()}
                />
            ) : isLoading ? (
                <div className="space-y-3">
                    <SectionSkeleton />
                    <SectionSkeleton />
                    <SectionSkeleton />
                </div>
            ) : routes.length === 0 ? (
                <NoticeCard title={`No route to ${to}`}>
                    {activeFilters.length > 0 ? (
                        <>
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Nothing gets there with your filters: {activeFilters.join(" · ")}.
                            </p>
                            <Button onClick={clearFilters}>
                                Clear filters
                            </Button>
                        </>
                    ) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                            None of your trackers has an official invite route to {to}, even through other trackers.
                            {destination?.num_routes_in === 0 && ` No tracker in the dataset recruits to ${to}.`}
                        </p>
                    )}
                    <div>
                        <Link to={pathwayTrackerPath(to)} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                            See who recruits to {to}
                        </Link>
                    </div>
                </NoticeCard>
            ) : (
                <div className={`space-y-3 ${previousDataDim}`}>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {routes.length === 1 ? "1 route" : `${routes.length} routes`} to{" "}
                        <Link to={pathwayTrackerPath(to)} className="font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400">
                            {to}
                        </Link>
                        , the best from each tracker you're in. Days count account age only; other requirements are listed in each step.
                    </p>
                    {from && !routes.some((r) => r.routes[0]?.from === from) && (
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                            No route from {from} to {to}
                            {activeFilters.length > 0 ? " with these filters" : ""}. These are the routes from your other trackers.
                        </p>
                    )}
                    {routes.map((route, i) => {
                        const isFrom = from !== null && route.routes[0]?.from === from;
                        return (
                            <RouteCard
                                key={`${to}:${route.routes[0]?.from ?? i}`}
                                route={route}
                                isBest={i === 0}
                                defaultOpen={i === 0 || isFrom}
                                highlighted={isFrom}
                                links={links}
                                byName={byName}
                            />
                        );
                    })}
                </div>
            )}
        </div>
    );
}
