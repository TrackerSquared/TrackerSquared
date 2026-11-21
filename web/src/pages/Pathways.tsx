import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { DestinationPicker } from "../components/pathways/DestinationPicker";
import { PathwaysNavCard } from "../components/pathways/PathwaysNavCard";
import { PathwayTrackerTable, type TrackerStatColumn } from "../components/pathways/PathwayTrackerTable";
import { PathwayAvatar } from "../components/pathways/PathwayAvatar";
import { queries } from "../api/queries";
import type { Tracker } from "../types/tracker";
import type { PathwayTracker } from "../types/pathways";
import type { PathwayLinks } from "../hooks/usePathways";
import { BrowseIcon, JoinableIcon, RecruitersIcon, RouteMapIcon } from "../components/pathways/PathwaysIcons";
import { InviteForumsIcon } from "../components/tracker/ProgressionIcons";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../components/ui/SectionCard";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { useJoinableNow, usePathwayLinks, usePathwaysStatus, usePathwayTrackers } from "../hooks/usePathways";
import { loadSavedFilters } from "../hooks/usePathwayFilters";
import { getApiErrorMessage } from "../api/client";
import { findRoutePath, legacyPathwaysPath, pathwayTrackerPath, topJoinable, topRecruiters } from "../utils/pathwayDirectory";
import { formatDate, formatShortDuration } from "../utils/format";
import { buttonClass } from "../components/ui/buttonStyles";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";

// How many rows the Joinable now and best recruiters previews show.
const MIN_PREVIEW = 3;
const MAX_PREVIEW = 5;

// How many avatars fit at each table width (see the column's width), with
// the visibility for the avatars past the previous step and the "+N" shown
// at that step.
const AVATAR_STEPS = [
    { count: 2, avatar: "inline-flex", more: "inline-flex @3xl:hidden" },
    { count: 4, avatar: "hidden @3xl:inline-flex", more: "hidden @3xl:inline-flex @4xl:hidden" },
    { count: 6, avatar: "hidden @4xl:inline-flex", more: "hidden @4xl:inline-flex" },
];

// The trackers one of yours can get you into now, best recruiters first, on
// one line. Each links to its route from `from`, and "+N" to the rest.
function JoinableAvatars({ from, into, byName, links }: { from: string; into: string[]; byName: Map<string, PathwayTracker>; links: PathwayLinks }) {
    if (into.length === 0) return <span className="text-xs font-normal text-fg-muted">—</span>;
    const sorted = [...into].sort((a, b) => (byName.get(b)?.num_routes_out ?? 0) - (byName.get(a)?.num_routes_out ?? 0) || a.localeCompare(b));
    const last = AVATAR_STEPS[AVATAR_STEPS.length - 1];
    const stepFor = (i: number) => AVATAR_STEPS.find((s) => i < s.count) ?? last;
    const ring = "rounded-lg hover:ring-2 hover:ring-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
    return (
        <span className="flex flex-nowrap gap-1">
            {sorted.slice(0, last.count).map((to, i) => (
                <Link key={to} to={findRoutePath(to, from)} title={`${to}: see the route from ${from}`} className={`${ring} shrink-0 ${stepFor(i).avatar}`}>
                    <PathwayAvatar name={to} abbr={byName.get(to)?.info.abbr} links={links} size="xs" />
                </Link>
            ))}
            {AVATAR_STEPS.filter((s) => sorted.length > s.count).map((s) => (
                <Link
                    key={s.count}
                    to={pathwayTrackerPath(from)}
                    title={sorted.slice(s.count).join(", ")}
                    className={`${ring} ${s.more} shrink-0 items-center justify-center h-7 min-w-7 px-1 bg-muted text-2xs font-bold text-fg-muted`}
                >
                    +{sorted.length - s.count}
                </Link>
            ))}
        </span>
    );
}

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

    const topReady = useMemo(
        () => topJoinable(joinable.ready, byName, MAX_PREVIEW).flatMap((g) => byName.get(g.to) ?? []),
        [joinable.ready, byName]
    );
    // The trackers each of yours could get you into right now.
    const joinableFrom = useMemo(() => {
        const into = new Map<string, string[]>();
        for (const group of joinable.ready) {
            for (const from of new Set(group.routes.map((r) => r.from))) into.set(from, [...(into.get(from) ?? []), group.to]);
        }
        return into;
    }, [joinable.ready]);
    // Your own tracker for each dataset name, for your class and join date.
    const { data: appTrackers } = useQuery(queries.trackers.list());
    const yours = useMemo(() => {
        const bySlug = new Map((appTrackers ?? []).map((t) => [t.slug, t]));
        const byName = new Map<string, Tracker>();
        for (const [name, slug] of links.trackerSlugs) {
            const tracker = bySlug.get(slug);
            if (tracker) byName.set(name, tracker);
        }
        return byName;
    }, [appTrackers, links.trackerSlugs]);
    const withForums = useMemo(() => trackers.filter((t) => t.is_member && t.has_invite_forums), [trackers]);
    const topRecruiting = useMemo(() => topRecruiters(trackers, MAX_PREVIEW), [trackers]);
    // Side by side, both previews show the same number of rows so the cards
    // match: the shorter list's length, kept between the min and max.
    // Stacked, each shows up to the max on its own.
    const sideBySide = useMediaQuery("(min-width: 1024px)");
    const previewRows = sideBySide
        ? Math.min(MAX_PREVIEW, Math.max(MIN_PREVIEW, Math.min(topReady.length, topRecruiting.length)))
        : MAX_PREVIEW;
    const readyShown = topReady.slice(0, previewRows);
    const recruiters = topRecruiting.slice(0, previewRows);

    const isLoading = isDirectoryLoading && trackers.length === 0;
    // For lists of trackers you're in.
    const memberStats: TrackerStatColumn[] = [
        { label: "Recruits", value: (t) => t.num_routes_out },
        { label: "Joinable now", value: (t) => joinableFrom.get(t.name)?.length ?? 0 },
    ];
    const forumStats: TrackerStatColumn[] = [
        {
            label: "Your class",
            align: "left",
            width: "w-28",
            className: "hidden @xl:block",
            leading: true,
            value: (t) => yours.get(t.name)?.last_group_event?.to_group ?? "—",
        },
        {
            label: "Member for",
            className: "hidden @2xl:block",
            leading: true,
            value: (t) => {
                const joined = yours.get(t.name)?.join_date;
                return joined ? formatShortDuration((Date.now() - joined.getTime()) / 1000, 0) : "—";
            },
        },
        {
            label: "Can get you into",
            align: "left",
            // Room for 2, 4 or 6 avatars and a "+N", as the table widens.
            width: "w-24 @3xl:w-40 @4xl:w-56",
            className: "hidden @md:block",
            interactive: true,
            value: (t) => <JoinableAvatars from={t.name} into={joinableFrom.get(t.name) ?? []} byName={byName} links={links} />,
        },
        { label: "Recruits", value: (t) => t.num_routes_out },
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

            <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard
                    title="Joinable now"
                    icon={<JoinableIcon />}
                    badge={!joinable.isLoading && <CountBadge count={joinable.ready.length} noun="tracker" />}
                    subtitle={
                        <>
                            The ones you can apply to that recruit to the most others.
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
                            trackers={readyShown}
                            links={links}
                            linkTo={(t) => findRoutePath(t.name)}
                            stats={[{ label: "Recruits", value: (t) => t.num_routes_out }]}
                            showSince={false}
                        />
                    )}
                </SectionCard>

                <SectionCard
                    title="Your best recruiters"
                    icon={<RecruitersIcon />}
                    subtitle="The trackers you're in with official invites to the most others"
                    actions={recruiters.length > 0 && <SeeAll to="/pathways/browse?member=member">See all</SeeAll>}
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
                            showInviteForums="icon"
                            showType={false}
                            showSince={false}
                        />
                    )}
                </SectionCard>
            </div>

            <SectionCard
                title="Invite forum access"
                icon={<InviteForumsIcon />}
                badge={!isLoading && <CountBadge count={withForums.length} noun="tracker" />}
                subtitle="Trackers where your current class can see the invite forums"
                actions={withForums.length > 0 && <SeeAll to="/pathways/browse?member=member&forums=true">See all</SeeAll>}
            >
                {isLoading ? (
                    <SectionSkeleton />
                ) : withForums.length === 0 ? (
                    <SectionEmpty message="None of your current classes has invite forum access." />
                ) : (
                    <PathwayTrackerTable
                        trackers={withForums}
                        links={links}
                        stats={forumStats}
                        showMember={false}
                        showInviteForums={false}
                        showType={false}
                        showSince={false}
                    />
                )}
            </SectionCard>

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
