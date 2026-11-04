import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CountBadge, SectionCard, SectionSkeleton } from "../components/ui/SectionCard";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../components/ui/buttonStyles";
import { InviteForumsIcon } from "../components/tracker/ProgressionIcons";
import { PathwayAvatar } from "../components/pathways/PathwayAvatar";
import { InviteList } from "../components/pathways/InviteList";
import { BestRoutesIn } from "../components/pathways/BestRoutesIn";
import { InviteForumsGate } from "../components/pathways/InviteForumsGate";
import { gateState } from "../utils/inviteForums";
import { BackLink } from "../components/pathways/PathwaysPageHeader";
import { LockIcon, RecruitersIcon } from "../components/pathways/PathwaysIcons";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { NoticeCard } from "../components/ui/NoticeCard";
import { usePathwayLinks, usePathwayTracker, type PathwayLinks } from "../hooks/usePathways";
import type { PathwayTrackerDetail } from "../types/pathways";
import { findRoutePath } from "../utils/pathwayDirectory";
import { parseTypes, routeStatus } from "../utils/pathwayRequirements";
import { trackerPath } from "../utils/trackers";

const PAGE_CLASS = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6";
// Descriptions longer than this are cut to two lines until expanded.
const LONG_DESCRIPTION = 180;

function Header({ detail, links }: { detail: PathwayTrackerDetail; links: PathwayLinks }) {
    const [showAll, setShowAll] = useState(false);
    const { info } = detail;
    const slug = links.trackerSlugs.get(detail.name);
    const meta = [parseTypes(info.type).join(", "), info.country, info.birthdate && `Since ${info.birthdate}`].filter(Boolean);
    const isLong = info.description.length > LONG_DESCRIPTION;

    return (
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
                <PathwayAvatar name={detail.name} abbr={info.abbr} links={links} size="lg" />
                <div className="min-w-0 space-y-1">
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                        {detail.name}
                        {info.abbr && info.abbr !== detail.name && (
                            <span className="ml-2 text-base font-semibold text-slate-400 dark:text-slate-500">{info.abbr}</span>
                        )}
                    </h1>
                    {meta.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{meta.join(" · ")}</p>}
                    {info.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
                            <span className={isLong && !showAll ? "line-clamp-2" : ""}>{info.description}</span>
                            {isLong && (
                                <button
                                    type="button"
                                    onClick={() => setShowAll((v) => !v)}
                                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                    {showAll ? "Show less" : "Show more"}
                                </button>
                            )}
                        </p>
                    )}
                </div>
            </div>
            <div className="shrink-0">
                {detail.is_member
                    ? slug && (
                          <Link to={trackerPath({ slug })} className={PRIMARY_BUTTON_CLASS}>
                              Open tracker
                          </Link>
                      )
                    : detail.routes_in.length > 0 && (
                          <Link to={findRoutePath(detail.name)} className={PRIMARY_BUTTON_CLASS}>
                              Find a route
                          </Link>
                      )}
            </div>
        </div>
    );
}

// Where this tracker's invites lead, behind the invite forum access most of
// them need. Its look says whether you can use them: unlocked, locked, or a
// preview if you're not in.
function RecruitsTo({ detail, links }: { detail: PathwayTrackerDetail; links: PathwayLinks }) {
    const ready = detail.routes_out.filter((r) => routeStatus(r) === "ready").length;
    const state = gateState(detail);
    const look = {
        preview: {
            icon: <RecruitersIcon />,
            iconClassName: undefined,
            subtitle: `What joining ${detail.name} opens up, as a new account`,
        },
        unlocked: {
            icon: <InviteForumsIcon />,
            iconClassName: "text-emerald-600 dark:text-emerald-400",
            subtitle: `You can see the invite forums${ready > 0 ? ` · ${ready} ready to apply for` : ""}`,
        },
        locked: {
            icon: <LockIcon />,
            iconClassName: "text-amber-500 dark:text-amber-400",
            subtitle: "Most of these need invite forum access first",
        },
    }[state];

    return (
        <SectionCard
            title="Recruits to"
            icon={look.icon}
            iconClassName={look.iconClassName}
            badge={<CountBadge count={detail.routes_out.length} noun="tracker" />}
            subtitle={look.subtitle}
        >
            <InviteForumsGate detail={detail} links={links} />
            <InviteList routes={detail.routes_out} show="to" emptyText={`${detail.name} has no official invite threads to other trackers.`} />
        </SectionCard>
    );
}

function RecruitedFrom({ detail }: { detail: PathwayTrackerDetail }) {
    return (
        <SectionCard
            title="Recruited from"
            badge={<CountBadge count={detail.routes_in.length} noun="tracker" />}
            subtitle="Trackers with an official invite thread to here. Ones you're in show your progress."
        >
            <InviteList routes={detail.routes_in} show="from" emptyText={`No tracker has an official invite thread to ${detail.name}.`} />
        </SectionCard>
    );
}

// One tracker from the pathways dataset. What comes first depends on where
// you stand: routes in if you're not a member, then what it recruits to.
export function PathwayTracker() {
    const { name = "" } = useParams<{ name: string }>();
    const { detail, notFound, isLoading, error, refetch } = usePathwayTracker(name);
    const links = usePathwayLinks();

    if (notFound) {
        return (
            <div className={PAGE_CLASS}>
                <BackLink to="/pathways/browse" label="Browse trackers" />
                <NoticeCard as="h1" title={`${name} isn't in the pathways data`}>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Tracker names must match the dataset exactly.</p>
                    <Link to="/pathways/browse" className={SECONDARY_BUTTON_CLASS}>
                        Browse trackers
                    </Link>
                </NoticeCard>
            </div>
        );
    }

    if (error && !detail) {
        return (
            <div className={PAGE_CLASS}>
                <BackLink to="/pathways/browse" label="Browse trackers" />
                <ErrorBanner message={`Couldn't load ${name}: ${error.message}`} onAction={() => refetch(true)} />
            </div>
        );
    }

    if (isLoading || !detail) {
        return (
            <div className={PAGE_CLASS}>
                <BackLink to="/pathways/browse" label="Browse trackers" />
                <SectionSkeleton />
                <SectionSkeleton />
            </div>
        );
    }

    return (
        <div className={PAGE_CLASS}>
            <BackLink to="/pathways/browse" label="Browse trackers" />
            <Header detail={detail} links={links} />

            {!detail.is_member ? (
                <>
                    <BestRoutesIn name={detail.name} />
                    <RecruitedFrom detail={detail} />
                    <RecruitsTo detail={detail} links={links} />
                </>
            ) : (
                <>
                    <RecruitsTo detail={detail} links={links} />
                    <RecruitedFrom detail={detail} />
                </>
            )}
        </div>
    );
}
