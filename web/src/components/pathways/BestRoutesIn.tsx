import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "../../api/client";
import { usePathwayLinks, usePathwayTrackers, useRoutesTo } from "../../hooks/usePathways";
import { loadSavedFilters } from "../../hooks/usePathwayFilters";
import { findRoutePath } from "../../utils/pathwayDirectory";
import { DEFAULT_ROUTE_FILTERS, describeRouteFilters } from "../../utils/pathwayFilters";
import { ErrorBanner } from "../ui/ErrorBanner";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { RouteMapIcon } from "./PathwaysIcons";
import { RouteCard } from "./RouteCard";

const SHOWN = 3;

// The cheapest routes into a tracker you're not in, from the route finder,
// using the filters last used there.
export function BestRoutesIn({ name }: { name: string }) {
    const filters = useMemo(() => loadSavedFilters() ?? DEFAULT_ROUTE_FILTERS, []);
    const { routes, isLoading, error, refetch } = useRoutesTo(name, filters);
    const { byName } = usePathwayTrackers();
    const links = usePathwayLinks();
    const notes = describeRouteFilters(filters);

    return (
        <SectionCard
            title="Your best routes in"
            icon={<RouteMapIcon />}
            badge={!isLoading && !error && <CountBadge count={routes.length} noun="route" />}
            subtitle={
                <>
                    The cheapest way in from each tracker you're in.
                    {notes.length > 0 && <> Using your saved filters: {notes.join(" · ").toLowerCase()}.</>}
                </>
            }
            actions={
                routes.length > SHOWN && (
                    <Link to={findRoutePath(name)} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                        See all {routes.length} routes →
                    </Link>
                )
            }
        >
            {error && routes.length === 0 ? (
                <ErrorBanner message={`Couldn't find routes: ${getApiErrorMessage(error)}`} onAction={() => refetch(true)} />
            ) : isLoading ? (
                <SectionSkeleton />
            ) : routes.length === 0 ? (
                <SectionEmpty
                    message={
                        notes.length > 0
                            ? `None of your trackers has a route to ${name} with your saved filters.`
                            : `None of your trackers has an official invite route to ${name}, even through other trackers.`
                    }
                    action={
                        notes.length > 0 && (
                            <Link to={findRoutePath(name)} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                                Change filters →
                            </Link>
                        )
                    }
                />
            ) : (
                <div className="space-y-3">
                    {routes.slice(0, SHOWN).map((route, i) => (
                        <RouteCard
                            key={`${name}:${route.routes[0]?.from ?? i}`}
                            route={route}
                            isBest={i === 0}
                            defaultOpen={i === 0}
                            links={links}
                            byName={byName}
                        />
                    ))}
                </div>
            )}
        </SectionCard>
    );
}
