import { useMemo, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { DestinationPicker } from "../components/pathways/DestinationPicker";
import { PathwaysNavCard } from "../components/pathways/PathwaysNavCard";
import { PathwayTrackerTable, type TrackerStatColumn } from "../components/pathways/PathwayTrackerTable";
import { BrowseIcon, JoinableIcon, RecruitersIcon, RouteMapIcon } from "../components/pathways/PathwaysIcons";
import { InviteForumsIcon } from "../components/tracker/ProgressionIcons";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../components/ui/SectionCard";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { useJoinableNow, usePathwayLinks, usePathwaysStatus, usePathwayTrackers } from "../hooks/usePathways";
import { loadSavedFilters } from "../hooks/usePathwayFilters";
import { getApiErrorMessage } from "../api/client";
import { findRoutePath, legacyPathwaysPath, topJoinable, topRecruiters } from "../utils/pathwayDirectory";
import { DEFAULT_ROUTE_FILTERS, describeRouteFilters } from "../utils/pathwayFilters";
import { formatDate } from "../utils/format";
import { buttonClass } from "../components/ui/buttonStyles";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";

const TOP = 3;

function SeeAll({ to, children }: { to: string; children: ReactNode }) {
    return (
        <Link to={to} className="text-xs font-semibold text-accent-fg hover:underline">
            {children} →
        </Link>
    );
}

// The Pathways landing page: what you can do now, and the way into each
// Pathways page.
export function Pathways() {
    // Old links from before the dashboard, e.g. /pathways?tab=joinable.
    const [searchParams] = useSearchParams();
    const legacy = legacyPathwaysPath(searchParams);
    if (legacy) return <Navigate to={legacy} replace />;
    return <PathwaysDashboard />;
}

function PathwaysDashboard() {
    const navigate = useNavigate();
    const status = usePathwaysStatus();
    const { trackers, byName, isLoading: isDirectoryLoading, error: directoryError, refetch } = usePathwayTrackers();
    const links = usePathwayLinks();

    // The joinable counts use the filters last used on the route finder, so
    // they match what it and Joinable now show.
    const joinableFilters = useMemo(() => {
        const saved = loadSavedFilters();
        return { activeOnly: saved?.activeOnly ?? false, inviteForumsOnly: saved?.inviteForumsOnly ?? false };
    }, []);
    const joinable = useJoinableNow(joinableFilters);
    const filterNotes = describeRouteFilters({ ...DEFAULT_ROUTE_FILTERS, ...joinableFilters });

    const topReady = useMemo(
        () => topJoinable(joinable.ready, byName, TOP).flatMap((g) => {
            const tracker = byName.get(g.to);
            return tracker ? [{ tracker, invites: g.routes.length }] : [];
        }),
        [joinable.ready, byName]
    );
    // How many trackers each of yours could get you into right now.
    const joinableFrom = useMemo(() => {
        const counts = new Map<string, number>();
        for (const group of joinable.ready) {
            for (const from of new Set(group.routes.map((r) => r.from))) counts.set(from, (counts.get(from) ?? 0) + 1);
        }
        return counts;
    }, [joinable.ready]);
    const invitesTo = useMemo(() => new Map(topReady.map((r) => [r.tracker.name, r.invites])), [topReady]);
    const withForums = useMemo(() => trackers.filter((t) => t.is_member && t.has_invite_forums), [trackers]);
    const recruiters = useMemo(() => topRecruiters(trackers, TOP), [trackers]);

    const isLoading = isDirectoryLoading && trackers.length === 0;
    // For lists of trackers you're in.
    const memberStats: TrackerStatColumn[] = [
        { label: "Recruits", value: (t) => t.num_routes_out },
        { label: "Joinable now", value: (t) => joinableFrom.get(t.name) ?? 0 },
    ];

    return (
        <PageShell>
            <PageHeader
                back
                title="Pathways"
                subtitle="Find the fastest way into a tracker through official invite threads, using your progress on the trackers you're in."
            />

            <Card className="p-4 sm:p-5 space-y-2">
                <label className="block text-xs font-bold text-fg-secondary">Where do you want to go?</label>
                <DestinationPicker
                    value=""
                    onChange={(name) => name && navigate(findRoutePath(name))}
                    trackers={trackers}
                    links={links}
                    disabled={isLoading}
                />
            </Card>

            <div className="grid gap-4 sm:grid-cols-3">
                <PathwaysNavCard
                    to="/pathways/joinable"
                    icon={<JoinableIcon />}
                    label="Joinable now"
                    value={joinable.isLoading ? "–" : joinable.ready.length}
                />
                <PathwaysNavCard to="/pathways/browse" icon={<BrowseIcon />} label="Trackers" value={isLoading ? "–" : trackers.length} />
                <PathwaysNavCard to="/pathways/routes" icon={<RouteMapIcon />} label="Find a route" />
            </div>

            {directoryError && trackers.length === 0 && (
                <ErrorBanner message={`Couldn't load the pathways data: ${getApiErrorMessage(directoryError)}`} onAction={() => refetch()} />
            )}

            <SectionCard
                title="Joinable now"
                icon={<JoinableIcon />}
                badge={!joinable.isLoading && <CountBadge count={joinable.ready.length} noun="tracker" />}
                subtitle={
                    <>
                        The ones you can apply to that recruit to the most others.
                        {filterNotes.length > 0 && <> Using your saved filters: {filterNotes.join(" · ").toLowerCase()}.</>}
                        {joinable.manual.length > 0 && (
                            <>
                                {" "}
                                {joinable.manual.length} more {joinable.manual.length === 1 ? "is" : "are"} ready except for manual checks.
                            </>
                        )}
                    </>
                }
                actions={joinable.ready.length + joinable.manual.length > 0 && <SeeAll to="/pathways/joinable">See all</SeeAll>}
            >
                {joinable.error && joinable.routes.length === 0 ? (
                    <ErrorBanner message={`Couldn't load joinable invites: ${getApiErrorMessage(joinable.error)}`} onAction={() => joinable.refetch()} />
                ) : joinable.isLoading || isLoading ? (
                    <SectionSkeleton />
                ) : topReady.length === 0 ? (
                    <SectionEmpty
                        message="Nothing is fully met yet. Search for a tracker to see how close you are."
                        action={
                            <Link to="/pathways/routes" className={buttonClass("secondary")}>
                                Find a route
                            </Link>
                        }
                    />
                ) : (
                    <PathwayTrackerTable
                        trackers={topReady.map((r) => r.tracker)}
                        links={links}
                        linkTo={(t) => findRoutePath(t.name)}
                        stats={[
                            { label: "Invites", value: (t) => invitesTo.get(t.name) ?? 0 },
                            { label: "Recruits", value: (t) => t.num_routes_out },
                        ]}
                    />
                )}
            </SectionCard>

            <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard
                    title="Invite forum access"
                    icon={<InviteForumsIcon />}
                    badge={!isLoading && <CountBadge count={withForums.length} noun="tracker" />}
                    subtitle="Trackers where your current class can see the invite forums"
                >
                    {isLoading ? (
                        <SectionSkeleton />
                    ) : withForums.length === 0 ? (
                        <SectionEmpty message="None of your current classes has invite forum access." />
                    ) : (
                        <PathwayTrackerTable
                            trackers={withForums}
                            links={links}
                            stats={memberStats}
                            showMember={false}
                            showInviteForums={false}
                            showDetails={false}
                        />
                    )}
                </SectionCard>

                <SectionCard
                    title="Your best recruiters"
                    icon={<RecruitersIcon />}
                    subtitle="The trackers you're in with official invites to the most others"
                >
                    {isLoading ? (
                        <SectionSkeleton />
                    ) : recruiters.length === 0 ? (
                        <SectionEmpty message="None of your trackers has official invites to others in the dataset." />
                    ) : (
                        <PathwayTrackerTable
                            trackers={recruiters}
                            links={links}
                            stats={memberStats}
                            showMember={false}
                            showDetails={false}
                        />
                    )}
                </SectionCard>
            </div>

            <p className="text-center text-xs text-fg-subtle">
                Invite data from{" "}
                <a
                    href="https://github.com/handokota/trackerpathways"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold hover:text-accent-fg hover:underline"
                >
                    Tracker Pathways
                </a>{" "}
                {status && <> · updated {formatDate(status.generated_at)}</>}
            </p>
        </PageShell>
    );
}
