import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats } from "../../types/tracker";
import type { RatioRiskTier, RatioSafetyStatus } from "../../types/analytics";
import { calculateRatioSafety } from "../../api/analytics";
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

const TIER_PARAM = oneOfParam<TierFilter>(["all", "critical", "watch", "fortified", "stale"]);

const TIER_CHIP: Record<RatioRiskTier, string> = {
    critical: "bg-danger-soft text-danger-strong ring-danger-line",
    watch: "bg-warning-soft text-warning-strong ring-warning-line",
    fortified: "bg-success-soft text-success-strong ring-success-line",
};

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
            fortified: 0,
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
                    detail="Below required, or margin under 0.20"
                    onClick={() => toggleTier("critical")}
                    isPressed={selectedTier === "critical"}
                />
                <StatCard
                    label="Watch"
                    value={counts.watch}
                    tone={counts.watch > 0 ? "warn" : "default"}
                    detail="Ratio under 1.10, or margin under 0.50"
                    onClick={() => toggleTier("watch")}
                    isPressed={selectedTier === "watch"}
                />
                <StatCard
                    label="Fortified"
                    value={counts.fortified}
                    tone="good"
                    detail="Ratio 1.10+ and margin 0.50+"
                    onClick={() => toggleTier("fortified")}
                    isPressed={selectedTier === "fortified"}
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
                    <span className="text-[11px] font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-full">
                        {highlighted.length === counts.all ? counts.all : `${highlighted.length} of ${counts.all}`}
                    </span>
                }
                subtitle="Latest values. Buffer to danger is how much more you can download before falling below the required ratio: upload ÷ required ratio − download."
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
                    {ordered.map((s, index) => {
                        const dimmed = index >= highlighted.length;
                        const req = s.requiredRatio;
                        const curRatioText = !Number.isFinite(s.currentRatio)
                            ? "∞"
                            : s.currentRatio > 0
                            ? s.currentRatio.toFixed(2)
                            : "0.00";
                        const reqRatioText = s.isAssumedRatio
                            ? "1.00 (Default)"
                            : req != null
                            ? req.toFixed(2)
                            : "1.00 (Default)";

                        return (
                            <Fragment key={s.tracker.id}>
                            {index === highlighted.length && (
                                <div className="md:col-span-2 flex items-center gap-3 pt-2 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                                    <span>Other trackers</span>
                                    <span className="flex-1 border-t border-line-subtle" />
                                </div>
                            )}
                            <div
                                className={`p-5 rounded-xl border space-y-4 bg-well transition-opacity ${
                                    dimmed ? "opacity-50 hover:opacity-100" : ""
                                } ${
                                    s.riskTier === "critical"
                                        ? "border-danger-line"
                                        : s.riskTier === "watch"
                                        ? "border-warning-line"
                                        : "border-line"
                                }`}
                            >
                                {/* Card Top: Avatar, Name, Tier Badge */}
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
                                            <div className="text-[11px] text-fg-subtle font-medium">
                                                {trackerLabel(s.tracker)} • {s.sources.length
                                                    ? s.sources.map((src) => SOURCE_LABELS[src.source]).join(", ")
                                                    : "No sources"}
                                            </div>
                                        </div>
                                    </div>

                                    <span className={`${CHIP_CLASS} ${TIER_CHIP[s.riskTier]} whitespace-nowrap`}>{s.riskTierLabel}</span>
                                </div>

                                {/* Ratio Margin Bar */}
                                <div className="space-y-2 bg-well p-3.5 rounded-xl border border-line-subtle">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-fg-muted font-medium">
                                            Current Ratio: <strong className="text-fg">{curRatioText}</strong>
                                        </span>
                                        <span className="text-fg-muted font-medium">
                                            Required: <strong className="text-fg-secondary">{reqRatioText}</strong>
                                        </span>
                                    </div>

                                    {req != null && req > 0 ? (
                                        <div className="space-y-1.5">
                                            <div className="w-full h-2 bg-track rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all ${
                                                        s.riskTier === "critical"
                                                            ? "bg-danger"
                                                            : s.riskTier === "watch"
                                                            ? "bg-warning"
                                                            : "bg-success"
                                                    }`}
                                                    style={{
                                                        width: `${Math.min(
                                                            Math.max((s.currentRatio / (req * 2 || 1)) * 100, 6),
                                                            100
                                                        )}%`,
                                                    }}
                                                />
                                            </div>
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span>
                                                    {s.riskTier === "critical" ? (
                                                        <span className="text-danger-fg font-semibold">
                                                            {s.currentRatio < req
                                                                ? `Deficit: ${(req - s.currentRatio).toFixed(2)} below required`
                                                                : `Critical: Safety margin < 0.20 (+${s.ratioMargin?.toFixed(2)})`}
                                                        </span>
                                                    ) : s.riskTier === "watch" ? (
                                                        <span className="text-warning-fg font-semibold">
                                                            {s.currentRatio < 1.1
                                                                ? `Ratio below 1.10 (+${s.ratioMargin?.toFixed(2)} margin)`
                                                                : `Safety margin < 0.50 (+${s.ratioMargin?.toFixed(2)})`}
                                                        </span>
                                                    ) : (
                                                        <span className="text-success-fg font-semibold">
                                                            Healthy safety margin (+{s.ratioMargin?.toFixed(2)})
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="text-fg-subtle font-medium">
                                                    {s.currentRatio >= req * 2
                                                        ? `${(s.currentRatio / req).toFixed(1)}x required`
                                                        : `${Math.round((s.currentRatio / req) * 100)}% of required`}
                                                </span>
                                            </div>
                                        </div>
                                    ) : req === 0 ? (
                                        <div className="space-y-1.5">
                                            <div className="w-full h-2 bg-track rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full ${
                                                        s.riskTier === "watch" ? "bg-warning" : "bg-success"
                                                    }`}
                                                    style={{ width: "100%" }}
                                                />
                                            </div>
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className={s.riskTier === "watch" ? "text-warning-fg font-semibold" : "text-success-fg font-semibold"}>
                                                    {s.riskTier === "watch"
                                                        ? `Ratio below 1.10 (Req: 0.00)`
                                                        : `Required ratio is currently 0.00`}
                                                </span>
                                                <span className="text-fg-subtle font-medium">
                                                    Margin: +{curRatioText}
                                                </span>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="text-[11px] text-fg-subtle italic">
                                            No mandatory ratio enforced.
                                        </div>
                                    )}
                                </div>

                                {/* Key Stats: Buffer to Danger, Ratio Safety Margin & Emergency BP Reserve */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 text-xs">
                                    <div>
                                        <span className="text-fg-subtle block text-[10px] font-semibold uppercase">
                                            {req != null && req > 0 ? "Buffer to Danger" : "Download Headroom"}
                                        </span>
                                        <span
                                            className={`font-black text-sm ${
                                                (s.bufferToDangerBytes ?? 0) < 0
                                                    ? "text-danger-fg"
                                                    : "text-fg"
                                            }`}
                                        >
                                            {req === 0
                                                ? "∞ (Req 0.00)"
                                                : s.bufferToDangerBytes != null
                                                ? bytesToString(s.bufferToDangerBytes, settings.unitSystem)
                                                : "—"}
                                        </span>
                                    </div>

                                    <div>
                                        <span className="text-fg-subtle block text-[10px] font-semibold uppercase">
                                            Ratio Safety Margin
                                        </span>
                                        <span
                                            className={`font-black text-sm ${
                                                s.ratioMargin != null && s.ratioMargin < 0
                                                    ? "text-danger-fg"
                                                    : s.riskTier === "watch"
                                                    ? "text-warning-fg"
                                                    : "text-success-fg"
                                            }`}
                                        >
                                            {s.ratioMargin != null
                                                ? `${s.ratioMargin >= 0 ? "+" : ""}${s.ratioMargin === Infinity ? "∞" : s.ratioMargin.toFixed(2)}`
                                                : "—"}
                                        </span>
                                    </div>

                                    <div>
                                        <span
                                            className="text-fg-subtle flex items-center gap-1 text-[10px] font-semibold uppercase"
                                            title="Buffer you could get by spending your bonus points"
                                        >
                                            <CoinIcon className="w-3 h-3 text-warning" />
                                            Bonus Reserve
                                        </span>
                                        <span className="font-black text-sm text-fg">
                                            {s.emergencyBPReserveBytes != null && s.emergencyBPReserveBytes > 0
                                                ? `+${bytesToString(s.emergencyBPReserveBytes, settings.unitSystem)}`
                                                : "—"}
                                        </span>
                                    </div>
                                </div>

                                {/* Dormancy / Last Synced Health Footer */}
                                <div className="flex items-center justify-between pt-3 border-t border-line-subtle text-xs text-fg-subtle">
                                    <div className="flex items-center gap-1.5">
                                        <span
                                            className={`w-2 h-2 rounded-full ${
                                                s.daysSinceLastSync >= 30
                                                    ? "bg-danger"
                                                    : s.daysSinceLastSync >= 14
                                                    ? "bg-warning"
                                                    : "bg-success"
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
                                        <span className="flex items-center gap-1 text-danger-fg font-bold text-[10px] uppercase tracking-wider">
                                            <WarningIcon className="w-3.5 h-3.5" />
                                            30+ days without a sync
                                        </span>
                                    )}
                                </div>
                            </div>
                            </Fragment>
                        );
                    })}
                </div>

            </SectionCard>
        </div>
    );
}
