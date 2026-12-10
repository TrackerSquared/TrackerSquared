import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../../api/queries";
import type { Tracker, TrackerWithStats } from "../../../types/tracker";
import type { TrackerEvent } from "../../../types/trackerEvents";
import { useNow } from "../../../hooks/useNow";
import { useUrlState } from "../../../hooks/useUrlState";
import { NO_RUNNING_EVENTS, useRunningFreeleech } from "../../../hooks/useRunningFreeleech";
import { oneOfParam, storageKey } from "../../../utils/viewState";
import { nextSort } from "../../../utils/tableSort";
import { twoUnitAge, formatDate } from "../../../utils/format";
import { hasFreeleechPerk, trackerLabel } from "../../../utils/trackers";
import { FreeleechIcon } from "../../tracker/ProgressionIcons";
import { FreeleechMark } from "../../../ui/tracker-events/FreeleechMark";
import { TrackerEventsDrawer } from "../../../ui/tracker-events/TrackerEventsDrawer";
import { eventTiming } from "../../../ui/tracker-events/trackerEventsUi";
import { RangePills, type RangePillOption } from "../../common/RangePills";
import { SortableHeader } from "../../common/SortableHeader";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { SectionCard } from "../../ui/SectionCard";
import { StatCard } from "../../ui/StatCard";
import { Button } from "../../ui/Button";
import { ErrorBanner } from "../../ui/ErrorBanner";
import { FreeleechCalendar } from "./FreeleechCalendar";
import { freeleechTotals, periodWindow, trackerFrequency, type FreeleechPeriod, type TrackerFrequency } from "./freeleechFrequency";

const PERIODS: readonly RangePillOption<FreeleechPeriod>[] = [
    { value: "3M", label: "3 months", title: "The last 90 days" },
    { value: "1y", label: "1 year", title: "The last 365 days" },
    { value: "all", label: "All time", title: "Since freeleech was first recorded" },
];

type SortField = "name" | "events" | "time" | "share" | "average" | "longest" | "gap" | "last";

const PERIOD_PARAM = oneOfParam<FreeleechPeriod>(["3M", "1y", "all"]);
const SORT_PARAM = oneOfParam<SortField>(["name", "events", "time", "share", "average", "longest", "gap", "last"]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const PERIOD_KEY = storageKey("analytics", "freeleech_period");
const SORT_KEY = storageKey("analytics", "freeleech_sort");
const DIR_KEY = storageKey("analytics", "freeleech_dir");

interface Row {
    tracker: Tracker;
    freq: TrackerFrequency;
}

// What each column sorts by. Null sorts last, whichever way round.
const SORT_VALUE: Record<Exclude<SortField, "name">, (f: TrackerFrequency) => number | null> = {
    events: (f) => (f.events > 0 ? f.events : null),
    time: (f) => (f.events > 0 ? f.timeMs : null),
    share: (f) => (f.events > 0 ? f.share : null),
    average: (f) => f.averageMs,
    longest: (f) => f.longestMs,
    gap: (f) => f.medianGapMs,
    // Running counts as the most recent.
    last: (f) => (f.running ? Infinity : (f.lastEnded?.ends_at.getTime() ?? null)),
};

const duration = (ms: number | null) => (ms == null ? "—" : twoUnitAge(Math.round(ms / 60_000)));

function percent(share: number): string {
    if (share === 0) return "0%";
    if (share < 0.001) return "<0.1%";
    return `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
}

interface FreeleechTabProps {
    trackersWithStats: TrackerWithStats[];
}

// How often each active tracker has run freeleech over a period of its own
// (the page's range is usually too short to say), as the data has it: counts,
// time on freeleech, lengths and gaps. No forecast of the next one.
export function FreeleechTab({ trackersWithStats }: FreeleechTabProps) {
    const { data, isLoading, error, refetch } = useQuery(queries.trackerEvents.list());
    const now = useNow(60_000);
    const running = useRunningFreeleech();
    const [period, setPeriod] = useUrlState("period", PERIOD_PARAM, "1y", { remember: PERIOD_KEY });
    const [sortField, setSortField] = useUrlState("sort", SORT_PARAM, "events", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "desc", { remember: DIR_KEY });
    // The drawer, filtered to a tracker or showing them all.
    const [drawer, setDrawer] = useState<{ open: boolean; trackerSlug?: string }>({ open: false });

    // Analytics covers active trackers only.
    const trackers = useMemo(
        () => trackersWithStats.map(({ tracker }) => tracker).filter((t) => t.is_active),
        [trackersWithStats],
    );
    const events = useMemo(() => {
        const slugs = new Set(trackers.map((t) => t.slug));
        return (data ?? []).filter((e) => slugs.has(e.tracker_slug));
    }, [data, trackers]);

    const span = useMemo(() => periodWindow(period, events, now), [period, events, now]);
    const rows: Row[] = useMemo(() => {
        const freqs = trackerFrequency(events, trackers.map((t) => ({ slug: t.slug, createdAt: t.created_at.getTime() })), span);
        return trackers.map((tracker, i) => ({ tracker, freq: freqs[i] }));
    }, [events, trackers, span]);
    const totals = useMemo(() => freeleechTotals(events, rows.map((r) => r.freq)), [events, rows]);
    const withPerk = trackers.filter(hasFreeleechPerk);

    const sorted = useMemo(() => {
        const list = [...rows];
        const dir = sortDirection === "desc" ? -1 : 1;
        list.sort((a, b) => {
            if (sortField === "name") return dir * trackerLabel(a.tracker).localeCompare(trackerLabel(b.tracker));
            const va = SORT_VALUE[sortField](a.freq);
            const vb = SORT_VALUE[sortField](b.freq);
            if (va == null || vb == null) {
                if (va == null && vb == null) return trackerLabel(a.tracker).localeCompare(trackerLabel(b.tracker));
                return va == null ? 1 : -1;
            }
            return dir * (va - vb);
        });
        return list;
    }, [rows, sortField, sortDirection]);

    const handleSort = (field: SortField) => {
        const next = nextSort({ field: sortField, direction: sortDirection }, field, ["name"]);
        setSortField(next.field);
        setSortDirection(next.direction);
    };

    const header = (field: SortField, label: string, title: string, className = "") => (
        <SortableHeader
            field={field}
            label={label}
            title={title}
            sortField={sortField}
            sortDirection={sortDirection}
            onSort={handleSort}
            align={field === "name" ? "left" : "right"}
            className={className}
        />
    );
    const periodLabel = PERIODS.find((p) => p.value === period)?.label.toLowerCase() ?? "";
    // What the figures cover: the period, or less when records start later.
    const coverage = !span
        ? "No freeleech recorded yet"
        : span.fromFirstEvent
          ? `Since ${formatDate(new Date(span.start))}, when freeleech was first recorded`
          : `The last ${periodLabel}`;

    return (
        <div className="space-y-6">
            {error && <ErrorBanner message={`Failed to load freeleech events: ${error.message}`} onAction={() => void refetch()} />}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    label="Running now"
                    value={totals.running}
                    detail={totals.running === 1 ? "freeleech event" : "freeleech events"}
                    tone={totals.running > 0 ? "good" : "default"}
                    isLoading={isLoading}
                />
                <StatCard
                    label="Events"
                    value={totals.events}
                    detail={span?.fromFirstEvent ? `since ${formatDate(new Date(span.start))}` : `in the last ${periodLabel}`}
                    isLoading={isLoading}
                />
                <StatCard
                    label="Time on freeleech"
                    value={totals.timeMs > 0 ? duration(totals.timeMs) : "—"}
                    detail="added up across trackers"
                    title="Each tracker's time with any freeleech running, added up"
                    isLoading={isLoading}
                />
                <StatCard
                    label="Freeleech perk"
                    value={`${withPerk.length}/${trackers.length}`}
                    detail={withPerk.length > 0 ? withPerk.map(trackerLabel).join(", ") : "trackers whose group gives it"}
                    title="Trackers whose current group gives freeleech"
                />
            </div>

            <FreeleechCalendar
                events={events}
                trackers={trackers}
                now={now}
                onOpenTracker={(trackerSlug) => setDrawer({ open: true, trackerSlug })}
            />

            <SectionCard
                className="overflow-hidden"
                title="How often"
                icon={<FreeleechIcon strokeWidth={2} />}
                iconClassName="text-success-fg"
                subtitle={coverage}
                actions={
                    <>
                        <RangePills presets={PERIODS} value={period} onChange={setPeriod} />
                        <Button size="sm" onClick={() => setDrawer({ open: true })}>
                            All events
                        </Button>
                    </>
                }
            >
                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-line-subtle text-3xs font-semibold text-fg-subtle uppercase tracking-wider select-none">
                                {header("name", "Tracker", "Sort by name", "pl-6 sm:pl-7")}
                                {header("events", "Events", "Events that ran at any point in the period")}
                                {header("time", "Time", "Time with any freeleech running in the period; site and personal at once count once")}
                                {header("share", "Share", "Time on freeleech as a share of the period")}
                                {header("average", "Average", "Average length of an event")}
                                {header("longest", "Longest", "The longest event")}
                                {header("gap", "Median gap", "The median time between one stretch of freeleech ending and the next starting")}
                                {header("last", "Last", "Running now, or when the last one ended", "pr-6 sm:pr-7")}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle">
                            {sorted.map(({ tracker, freq }) => (
                                <FrequencyRow
                                    key={tracker.slug}
                                    tracker={tracker}
                                    freq={freq}
                                    now={now}
                                    running={running.get(tracker.slug) ?? NO_RUNNING_EVENTS}
                                    onOpen={() => setDrawer({ open: true, trackerSlug: tracker.slug })}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
            </SectionCard>

            <TrackerEventsDrawer
                isOpen={drawer.open}
                onClose={() => setDrawer((d) => ({ ...d, open: false }))}
                events={events}
                trackers={trackers}
                trackerSlug={drawer.trackerSlug}
            />
        </div>
    );
}

function Cell({ children, className = "" }: { children: ReactNode; className?: string }) {
    return <td className={`py-3.5 px-3 text-right tabular-nums whitespace-nowrap ${className}`}>{children}</td>;
}

function FrequencyRow({
    tracker,
    freq,
    now,
    running,
    onOpen,
}: {
    tracker: Tracker;
    freq: TrackerFrequency;
    now: number;
    running: TrackerEvent[];
    onOpen: () => void;
}) {
    const label = trackerLabel(tracker);
    const none = freq.events === 0;
    const last = freq.running ?? freq.lastEnded;
    return (
        <tr onClick={onOpen} className={`hover:bg-muted transition-colors cursor-pointer ${none ? "text-fg-subtle" : "text-fg-secondary"}`}>
            <td className="py-3.5 pl-6 sm:pl-7 pr-3">
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpen();
                    }}
                    title={`Show ${tracker.name}'s freeleech events`}
                    className="group flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                    <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="sm" className="rounded-lg shadow-2xs" />
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-bold text-fg group-hover:text-accent-fg transition-colors truncate">{tracker.name}</span>
                            <FreeleechMark tracker={tracker} running={running} />
                        </div>
                        {label !== tracker.name && <div className="text-3xs text-fg-subtle font-medium">{label}</div>}
                    </div>
                </button>
            </td>
            <Cell>
                {none ? (
                    "—"
                ) : (
                    <span title={`${freq.site} site, ${freq.personal} personal`}>
                        <span className="font-semibold text-fg">{freq.events}</span>
                        {freq.personal > 0 && (
                            <span className="text-fg-subtle">
                                {" "}
                                ({freq.site} / {freq.personal})
                            </span>
                        )}
                    </span>
                )}
            </Cell>
            <Cell>{none ? "—" : duration(freq.timeMs)}</Cell>
            <Cell>
                {none ? (
                    "—"
                ) : freq.fromAdded ? (
                    <span title={`Since added on ${formatDate(tracker.created_at)}`}>{percent(freq.share)}*</span>
                ) : (
                    percent(freq.share)
                )}
            </Cell>
            <Cell>{duration(freq.averageMs)}</Cell>
            <Cell>{duration(freq.longestMs)}</Cell>
            <Cell>{duration(freq.medianGapMs)}</Cell>
            <Cell className="pr-6 sm:pr-7">
                {last ? (
                    <span
                        className={freq.running ? "font-semibold text-success-fg" : ""}
                        title={`${formatDate(last.starts_at, true)} → ${formatDate(last.ends_at, true)}`}
                    >
                        {freq.running ? `Running · ${eventTiming(last, now)}` : eventTiming(last, now)}
                    </span>
                ) : (
                    "—"
                )}
            </Cell>
        </tr>
    );
}
