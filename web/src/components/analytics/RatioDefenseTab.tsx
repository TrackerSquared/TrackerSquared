import { Fragment, useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats } from "../../types/tracker";
import type { RatioRiskTier, RatioSafetyStatus } from "../../types/analytics";
import type { UnitSystemOption } from "../../types/settings";
import { calculateRatioSafety, RATIO_WATCH_FACTOR } from "../../api/analytics";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { SOURCE_LABELS } from "../../utils/sources";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam, stringParam } from "../../utils/viewState";
import { ChevronRightIcon, CoinIcon, SearchIcon, WarningIcon } from "../ui/icons";
import { CHIP_CLASS } from "../ui/chipStyles";
import { SectionCard, SectionEmpty } from "../ui/SectionCard";
import { StatCard } from "../ui/StatCard";
import { Button } from "../ui/Button";
import { inputClass } from "../ui/formStyles";

type TierFilter = RatioRiskTier | "stale" | "all";

const TIER_PARAM = oneOfParam<TierFilter>(["all", "critical", "watch", "good", "stale"]);

const TIER_CHIP: Record<RatioRiskTier, string> = {
    critical: "bg-danger-soft text-danger-strong ring-danger-line",
    watch: "bg-warning-soft text-warning-strong ring-warning-line",
    good: "bg-success-soft text-success-strong ring-success-line",
};

const TIER_LABEL: Record<RatioRiskTier, string> = {
    critical: "Critical",
    watch: "Watch",
    good: "Good",
};

const TIER_FILL: Record<RatioRiskTier, string> = {
    critical: "bg-danger",
    watch: "bg-warning",
    good: "bg-success",
};

const WATCH_PERCENT = Math.round((RATIO_WATCH_FACTOR - 1) * 100);

interface RatioDefenseTabProps {
    trackersWithStats: TrackerWithStats[];
}

export function RatioDefenseTab({ trackersWithStats }: RatioDefenseTabProps) {
    const { settings } = useSettings();
    const [selectedTier, setSelectedTier] = useUrlState("tier", TIER_PARAM, "all");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");

    const safetyStatuses = useMemo(() => {
        return calculateRatioSafety(trackersWithStats);
    }, [trackersWithStats]);

    const toggleTier = (tier: TierFilter) => setSelectedTier(selectedTier === tier ? "all" : tier);

    // Tier counts
    const counts = useMemo(() => {
        const c = {
            all: safetyStatuses.length,
            critical: 0,
            watch: 0,
            good: 0,
            stale: 0,
        };
        safetyStatuses.forEach((s) => {
            c[s.riskTier]++;
            if (s.isStale) c.stale++;
        });
        return c;
    }, [safetyStatuses]);

    // Search narrows the list. A selected card doesn't: its trackers move to
    // the top and the rest stay below, dimmed, so the page keeps its size.
    const matchesTier = (s: RatioSafetyStatus) =>
        selectedTier === "all" || (selectedTier === "stale" ? s.isStale : s.riskTier === selectedTier);

    const filteredStatuses = useMemo(() => {
        return safetyStatuses.filter((s) => {
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const nameMatch = s.tracker.name.toLowerCase().includes(q);
                const abbrMatch = trackerLabel(s.tracker).toLowerCase().includes(q);
                if (!nameMatch && !abbrMatch) return false;
            }
            return true;
        });
    }, [safetyStatuses, searchQuery]);

    const highlighted = filteredStatuses.filter(matchesTier);
    const others = selectedTier === "all" ? [] : filteredStatuses.filter((s) => !matchesTier(s));
    const ordered = [...highlighted, ...others];

    return (
        <div className="space-y-6">
            {/* Each card filters the list below; clicking it again shows everything. */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    label="Critical"
                    value={counts.critical}
                    tone={counts.critical > 0 ? "bad" : "default"}
                    detail="Below required, or buffer ratio without one"
                    onClick={() => toggleTier("critical")}
                    isPressed={selectedTier === "critical"}
                />
                <StatCard
                    label="Watch"
                    value={counts.watch}
                    tone={counts.watch > 0 ? "warn" : "default"}
                    detail={`Below buffer ratio, or under ${WATCH_PERCENT}% clear`}
                    onClick={() => toggleTier("watch")}
                    isPressed={selectedTier === "watch"}
                />
                <StatCard
                    label="Good"
                    value={counts.good}
                    tone="good"
                    detail={`${WATCH_PERCENT}%+ clear of every line`}
                    onClick={() => toggleTier("good")}
                    isPressed={selectedTier === "good"}
                />
                <StatCard
                    label="Not synced in 14+ days"
                    value={counts.stale}
                    tone={counts.stale > 0 ? "warn" : "default"}
                    detail={counts.stale > 0 ? "Trackers that may need attention" : "All trackers synced recently"}
                    onClick={() => toggleTier("stale")}
                    isPressed={selectedTier === "stale"}
                />
            </div>

            <SectionCard
                title="Ratio"
                badge={
                    <span className="text-2xs font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-full">
                        {highlighted.length === counts.all ? counts.all : `${highlighted.length} of ${counts.all}`}
                    </span>
                }
                subtitle="Latest values. Buffer is upload ÷ buffer ratio − download. To required is the same against the required ratio: how much more you can download before ratio watch."
                actions={
                    <>
                        {selectedTier !== "all" && (
                            <Button variant="ghost" size="sm" onClick={() => setSelectedTier("all")}>
                                Show all
                            </Button>
                        )}
                        <div className="relative w-full sm:w-56">
                            <SearchIcon className="w-4 h-4 text-fg-subtle absolute left-2.5 top-2" />
                            <input
                                type="text"
                                placeholder="Filter trackers…"
                                aria-label="Filter trackers"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={`${inputClass("sm")} w-full pl-8`}
                            />
                        </div>
                    </>
                }
            >
                {highlighted.length === 0 && (
                    <SectionEmpty
                        message={
                        counts.all === 0
                            ? "No active trackers have stats yet."
                            : filteredStatuses.length === 0
                            ? "No trackers match your search."
                            : "No trackers in this group."
                    }
                        action={
                            selectedTier !== "all" || searchQuery ? (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setSelectedTier("all");
                                        setSearchQuery("");
                                    }}
                                >
                                    Clear filters
                                </Button>
                            ) : undefined
                        }
                    />
                )}
                {/* Defense Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {ordered.map((s, index) => (
                        <Fragment key={s.tracker.slug}>
                            {index === highlighted.length && (
                                <div className="md:col-span-2 flex items-center gap-3 pt-2 text-3xs font-semibold uppercase tracking-wider text-fg-subtle">
                                    <span>Other trackers</span>
                                    <span className="flex-1 border-t border-line-subtle" />
                                </div>
                            )}
                            <RatioCard status={s} dimmed={index >= highlighted.length} unitSystem={settings.unitSystem} />
                        </Fragment>
                    ))}
                </div>

            </SectionCard>
        </div>
    );
}

// How far the ratio is from the line that matters most right now.
function marginText(s: RatioSafetyStatus): string {
    if (!s.hasDownload) return "Nothing downloaded yet";
    const r = s.currentRatio;
    const required = s.requiredRatio;
    const hard = required ?? s.bufferRatio;
    if (r < hard) return `${(hard - r).toFixed(2)} under ${required != null ? "required" : "buffer ratio"}`;
    if (r < s.bufferRatio) return `${(s.bufferRatio - r).toFixed(2)} under buffer ratio`;
    const requiredIsTop = required != null && required > s.bufferRatio;
    const top = requiredIsTop ? required : s.bufferRatio;
    return `+${(r - top).toFixed(2)} over ${requiredIsTop ? "required" : "buffer ratio"}`;
}

interface RatioCardProps {
    status: RatioSafetyStatus;
    dimmed: boolean;
    unitSystem: UnitSystemOption;
}

function RatioCard({ status: s, dimmed, unitSystem }: RatioCardProps) {
    const finite = Number.isFinite(s.currentRatio);
    const ratioText = !finite ? "∞" : !s.hasDownload ? "—" : s.currentRatio.toFixed(2);

    // A true linear scale: to twice the highest line, or to the ratio when
    // it's further out, so a 66.7 ratio has its 1.0 line near the start. An
    // infinite ratio fills the bar with the lines at the start.
    const topLine = Math.max(s.bufferRatio, s.requiredRatio ?? 0);
    const scaleMax = finite ? Math.max(topLine * 2, s.currentRatio) : Infinity;
    const at = (ratio: number) => `${Math.min(Math.max(ratio / scaleMax, 0), 1) * 100}%`;
    const fillWidth = !finite ? "100%" : at(s.currentRatio);

    return (
        <div
            className={`p-5 rounded-xl border space-y-4 bg-well transition-opacity ${
                dimmed ? "opacity-50 hover:opacity-100" : ""
            } ${
                s.riskTier === "critical" ? "border-danger-line" : s.riskTier === "watch" ? "border-warning-line" : "border-line"
            }`}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <TrackerAvatar
                        slug={s.tracker.slug} label={s.tracker.definition?.abbr}
                        name={s.tracker.name}
                        size="md"
                        className="rounded-xl shadow-2xs"
                    />
                    <div>
                        <Link
                            to={trackerPath(s.tracker)}
                            className="font-black text-fg text-sm sm:text-base hover:text-accent-fg transition-colors flex items-center gap-1.5 group"
                        >
                            <span>{s.tracker.name}</span>
                            <ChevronRightIcon className="w-3.5 h-3.5 text-fg-subtle group-hover:text-accent-fg group-hover:translate-x-0.5 transition-all" strokeWidth={2.5} />
                        </Link>
                        <div className="text-2xs text-fg-subtle font-medium">
                            {trackerLabel(s.tracker)} • {s.sources.length
                                ? s.sources.map((src) => SOURCE_LABELS[src.source]).join(", ")
                                : "No sources"}
                        </div>
                    </div>
                </div>

                <span className={`${CHIP_CLASS} ${TIER_CHIP[s.riskTier]} whitespace-nowrap`}>{TIER_LABEL[s.riskTier]}</span>
            </div>

            {/* Ratio against its lines */}
            <div className="space-y-2 bg-well p-3.5 rounded-xl border border-line-subtle">
                <div className="flex items-center justify-between gap-3 text-xs text-fg-muted font-medium">
                    <span>
                        Ratio <strong className="text-fg">{ratioText}</strong>
                    </span>
                    <span>
                        Buffer <strong className="text-fg-secondary">{s.bufferRatio.toFixed(2)}</strong>
                        {s.requiredRatio != null && (
                            <>
                                {" · "}Required <strong className="text-fg-secondary">{s.requiredRatio.toFixed(2)}</strong>
                            </>
                        )}
                    </span>
                </div>

                <div className="relative">
                    <div className="w-full h-2 bg-track rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${TIER_FILL[s.riskTier]}`} style={{ width: fillWidth }} />
                    </div>
                    <span
                        className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-fg-subtle"
                        style={{ left: at(s.bufferRatio) }}
                        title={`Buffer ratio ${s.bufferRatio.toFixed(2)}`}
                    />
                    {s.requiredRatio != null && s.requiredRatio > 0 && (
                        <span
                            className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-fg-secondary"
                            style={{ left: at(s.requiredRatio) }}
                            title={`Required ratio ${s.requiredRatio.toFixed(2)}`}
                        />
                    )}
                </div>

                <div className="text-2xs font-medium text-fg-subtle">{marginText(s)}</div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
                <KeyStat label="Buffer" title="Upload ÷ buffer ratio − download" negative={(s.bufferBytes ?? 0) < 0}>
                    {s.bufferBytes != null ? bytesToString(s.bufferBytes, unitSystem) : "—"}
                </KeyStat>
                <KeyStat
                    label="To required"
                    title="How much more you can download before falling below the required ratio"
                    negative={(s.requiredHeadroomBytes ?? 0) < 0}
                >
                    {s.requiredRatio === 0
                        ? "No limit"
                        : s.requiredHeadroomBytes != null
                        ? bytesToString(s.requiredHeadroomBytes, unitSystem)
                        : "—"}
                </KeyStat>
                <KeyStat
                    label="Bonus reserve"
                    title="Upload you could buy now with your bonus points, within the store's limits"
                    icon={<CoinIcon className="w-3 h-3 text-warning" />}
                >
                    {s.bonusReserveBytes != null && s.bonusReserveBytes > 0
                        ? `+${bytesToString(s.bonusReserveBytes, unitSystem)}`
                        : "—"}
                </KeyStat>
            </div>

            {/* Last synced */}
            <div className="flex items-center justify-between pt-3 border-t border-line-subtle text-xs text-fg-subtle">
                <div className="flex items-center gap-1.5">
                    <span
                        className={`w-2 h-2 rounded-full ${
                            s.daysSinceLastSync >= 30 ? "bg-danger" : s.daysSinceLastSync >= 14 ? "bg-warning" : "bg-success"
                        }`}
                    />
                    <span>
                        {s.daysSinceLastSync === 0
                            ? "Synced today"
                            : s.daysSinceLastSync === 1
                            ? "Synced yesterday"
                            : s.daysSinceLastSync < 999
                            ? `Synced ${s.daysSinceLastSync} days ago`
                            : "Never synced"}
                    </span>
                </div>
                {s.daysSinceLastSync >= 30 && (
                    <span className="flex items-center gap-1 text-danger-fg font-bold text-3xs uppercase tracking-wider">
                        <WarningIcon className="w-3.5 h-3.5" />
                        30+ days without a sync
                    </span>
                )}
            </div>
        </div>
    );
}

interface KeyStatProps {
    label: string;
    title: string;
    negative?: boolean;
    icon?: ReactNode;
    children: ReactNode;
}

function KeyStat({ label, title, negative, icon, children }: KeyStatProps) {
    return (
        <div>
            <span className="text-fg-subtle flex items-center gap-1 text-3xs font-semibold uppercase" title={title}>
                {icon}
                {label}
            </span>
            <span className={`font-black text-sm ${negative ? "text-danger-fg" : "text-fg"}`}>{children}</span>
        </div>
    );
}
