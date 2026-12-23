import { useState } from "react";
import type { BonusConversionTarget } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { calculateTierBreakdowns, type CalculatedTier } from "../../utils/bonusTierCalculator";
import type { PurchasePlan, StoreGate, StoreState, StoreStatus } from "../../utils/bonusConversion";
import { bytesToString } from "../../utils/format";
import { CheckIcon, ChevronDownIcon } from "../ui/icons";

interface BonusTierDrawerCardProps {
  currentBonus?: number | null;
  target?: BonusConversionTarget;
  targetType: "upload" | "tokens";
  dailyBonus?: number | null;
  // Whether the store sells upload now and what to buy. Tokens have neither.
  store?: StoreInfo;
}

export interface StoreInfo {
  status: StoreStatus;
  plan: PurchasePlan | null;
  // Download that would reopen the store; null when it isn't known.
  reopenNow: number | null;
}

const PILL: Record<StoreState, { label: string; className: string }> = {
  unlimited: { label: "Open", className: "bg-success-soft text-success-strong ring-success-line" },
  open: { label: "Open", className: "bg-success-soft text-success-strong ring-success-line" },
  locked: { label: "Locked", className: "bg-danger-soft text-danger-strong ring-danger-line" },
  unknown: { label: "Unknown", className: "bg-muted text-fg-muted ring-line" },
};

// Whether the store sells upload right now, in the same words wherever it shows.
export function StoreStatePill({ state }: { state: StoreState }) {
  const { label, className } = PILL[state];
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 ring-1 ${className}`}>
      {label}
    </span>
  );
}

// Drawn in the --tone around it: the bonus points colour in BonusPointsSection.
export function BonusTierDrawerCard({
  currentBonus,
  target,
  targetType,
  dailyBonus,
  store,
}: BonusTierDrawerCardProps) {
  const { settings } = useSettings();
  // A store with no limits shows just as it would without them.
  const limited = store != null && store.status.state !== "unlimited" ? store : null;
  const locked = limited?.status.state === "locked";
  // Nothing can be bought while the store is locked, so no tier counts as affordable.
  const buyable = (tier: CalculatedTier) => tier.isUnlocked && !locked;
  const next = (tier: CalculatedTier) => tier.isNextTarget && !locked;

  // Multi-tier starts closed no matter what
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const summary = calculateTierBreakdowns(
    currentBonus,
    target,
    targetType,
    dailyBonus,
    settings.unitSystem
  );

  if (!summary || summary.totalTiers === 0) {
    return null;
  }

  const {
    tiers,
    totalTiers,
    bestRateStr,
    bestRateUnit,
  } = summary;

  // Single Tier View: Sits open permanently, no dots, no toggle button
  if (totalTiers === 1) {
    const singleTier = tiers[0];
    return (
      <div className="bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-4 shadow-xs hover:shadow-md transition-all space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-tone-soft text-tone-fg border border-tone-line flex items-center justify-center shrink-0 shadow-2xs">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
              </svg>
            </div>
            <h3 className="text-xs font-bold text-fg-muted uppercase tracking-wider">
              Bonus Store
            </h3>
            {limited && <StoreStatePill state={limited.status.state} />}
          </div>
          <div className="text-xs text-fg-muted font-medium">
            <span>Rate: </span>
            <span className="font-bold text-fg">
              {singleTier.rateStr} {singleTier.rateUnit}
            </span>
          </div>
        </div>

        {/* Stats Content without dots */}
        <div className="pt-2 border-t border-line-strong">
          <div className="bg-well rounded-xl p-3.5 sm:p-4 border border-line shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
            {/* Column 1: Exchange Item & Cost */}
            <div className="min-w-[150px] space-y-0.5">
              <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                Exchange Item
              </span>
              <div className="text-base sm:text-lg font-black text-fg tracking-tight">
                {singleTier.rewardStr}
              </div>
              <div className="text-xs font-semibold text-fg-muted">
                {singleTier.points.toLocaleString()} BP
              </div>
            </div>

            {/* Column 2: Effective Rate */}
            <div className="min-w-[140px] space-y-0.5">
              <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                Effective Rate
              </span>
              <div className="text-sm font-bold text-fg">
                {singleTier.rateStr}{" "}
                <span className="text-xs font-normal text-fg-subtle">{singleTier.rateUnit}</span>
              </div>
              <div className="text-xs text-fg-subtle font-medium">Standard Rate</div>
            </div>

            {/* Column 3: Purchasable Balance */}
            <div className="min-w-[140px] space-y-1">
              <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                Purchasable Balance
              </span>
              <div>
                {locked ? (
                  <LockedChip />
                ) : singleTier.isUnlocked ? (
                  <div className="space-y-0.5">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-success-strong bg-success-soft px-2 py-0.5 rounded-md ring-1 ring-success/20">
                      <span>{singleTier.timesHit}x Affordable</span>
                    </span>
                    <div className="text-2xs text-fg-muted font-medium">
                      Yields {singleTier.totalValuePurchasedStr}
                    </div>
                  </div>
                ) : (
                  <span className="inline-flex items-center text-xs font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-md">
                    0x (Not yet unlocked)
                  </span>
                )}
              </div>
            </div>

            {/* Column 4: Closeness & Progress */}
            <div className="min-w-[180px] md:max-w-[220px] flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-fg-muted">
                  {singleTier.isUnlocked ? "To Next Multiple" : "Tier Progress"}
                </span>
                <span className="font-bold text-fg">
                  {singleTier.isUnlocked
                    ? `${singleTier.nextHitProgressPct}%`
                    : `${singleTier.progressPct}%`}
                </span>
              </div>

              <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    singleTier.isUnlocked ? "bg-success" : "bg-tone"
                  }`}
                  style={{
                    width: `${
                      singleTier.isUnlocked
                        ? singleTier.nextHitProgressPct
                        : singleTier.progressPct
                    }%`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-2xs text-fg-muted">
                <span>
                  {singleTier.isUnlocked
                    ? `${singleTier.pointsToNextHit.toLocaleString()} BP to next`
                    : `${singleTier.neededPoints.toLocaleString()} BP needed`}
                </span>
                {singleTier.etaStr && (
                  <span className="font-semibold text-tone-fg">
                    {singleTier.etaStr}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        {limited && <StoreDetails store={limited} showLimits />}
      </div>
    );
  }

  // Multi-Tier View: Entire widget is clickable to expand/collapse, simple arrow in top right
  return (
    <div
      onClick={() => setIsExpanded((prev) => !prev)}
      className="bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-4 shadow-xs hover:shadow-md transition-all duration-300 space-y-3.5 cursor-pointer select-none group"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setIsExpanded((prev) => !prev);
        }
      }}
      aria-expanded={isExpanded}
      title={isExpanded ? "Click to collapse tier breakdown" : "Click to view tier breakdown"}
    >
      {/* 1. Header Row */}
      <div className="flex items-center justify-between">
        {/* Left: Star Badge & Title */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-tone-soft text-tone-fg border border-tone-line flex items-center justify-center shrink-0 shadow-2xs">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
            </svg>
          </div>
          <h3 className="text-xs font-bold text-fg-muted uppercase tracking-wider">
            Bonus Store
          </h3>
          {limited && <StoreStatePill state={limited.status.state} />}
        </div>

        {/* Right: Best Rate & Simple Chevron Arrow */}
        <div className="flex items-center gap-3">
          <div className="text-xs text-fg-muted font-medium">
            <span>Best Rate: </span>
            <span className="font-bold text-fg">
              {bestRateStr} {bestRateUnit}
            </span>
          </div>

          <div className="text-fg-muted group-hover:text-fg-secondary transition-colors p-0.5">
            <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${
                isExpanded ? "rotate-180" : ""
              }`} strokeWidth={2.5} />
          </div>
        </div>
      </div>

      {/* 2. Collapsed View: Horizontal Milestone Track */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-250 ease-in-out ${
          !isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-2 pb-1 border-t border-line-strong">
            <TierTrack tiers={tiers} locked={locked} />
            {limited && <StoreDetails store={limited} />}
          </div>
        </div>
      </div>

      {/* 3. Expanded View: Vertical Connected Timeline Table (Floating down animation) */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-350 ease-out ${
          isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-3 border-t border-line-strong space-y-3">
            <div className="relative pl-7 sm:pl-9 space-y-3.5">
              {/* Connected Vertical Timeline Track */}
              <div
                className={`absolute left-3 sm:left-4 top-4 bottom-4 w-0.5 bg-track z-0 ${
                  isExpanded ? "animate-expand-track" : ""
                }`}
              />

              {tiers.map((tier, idx) => {
                return (
                  <div
                    key={tier.tierIndex}
                    className={`relative flex items-start gap-3 ${
                      isExpanded ? "animate-float-down" : ""
                    }`}
                    style={{ animationDelay: `${idx * 65}ms` }}
                  >
                    {/* Dot on the vertical line */}
                    <div
                      className={`absolute -left-7 sm:-left-9 top-3.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold z-10 transition-all duration-200 ${
                        buyable(tier)
                          ? "bg-success text-on-solid shadow-xs"
                          : next(tier)
                          ? "bg-tone text-on-solid ring-2 ring-tone/30 shadow-2xs"
                          : "bg-raised text-fg-subtle border-2 border-line-emphasis"
                      }`}
                    >
                      {buyable(tier) ? (
                        <CheckIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
                      ) : (
                        tier.tierIndex
                      )}
                    </div>

                    {/* Tier Row Card */}
                    <div className="flex-1 bg-well rounded-xl p-3.5 sm:p-4 border border-line shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 hover:border-line-emphasis transition-colors">
                      {/* Column 1: Tier Identity & Reward */}
                      <div className="min-w-[150px] space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                            Tier {tier.tierIndex}
                          </span>
                          {tier.isBestRate && (
                            <span className="text-3xs font-bold text-tone-fg bg-tone-soft px-1.5 py-0.2 rounded ring-1 ring-tone-line">
                              ★ Best Rate
                            </span>
                          )}
                        </div>
                        <div className="text-base sm:text-lg font-black text-fg tracking-tight">
                          {tier.rewardStr}
                        </div>
                        <div className="text-xs font-semibold text-fg-muted">
                          {tier.points.toLocaleString()} BP
                        </div>
                      </div>

                      {/* Column 2: Rate & Efficiency */}
                      <div className="min-w-[140px] space-y-0.5">
                        <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                          Effective Rate
                        </span>
                        <div className="text-sm font-bold text-fg">
                          {tier.rateStr} <span className="text-xs font-normal text-fg-subtle">{tier.rateUnit}</span>
                        </div>
                        <div className="text-xs">
                          {tier.efficiencyPct > 0 ? (
                            <span className="font-semibold text-success-fg">
                              +{tier.efficiencyPct}% vs Base Tier
                            </span>
                          ) : (
                            <span className="font-medium text-fg-subtle">Baseline Rate</span>
                          )}
                        </div>
                      </div>

                      {/* Column 3: Times Hit / Affordable */}
                      <div className="min-w-[140px] space-y-1">
                        <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                          Purchasable Balance
                        </span>
                        <div>
                          {locked ? (
                            <LockedChip />
                          ) : tier.isUnlocked ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-success-strong bg-success-soft px-2 py-0.5 rounded-md ring-1 ring-success/20">
                                <span>{tier.timesHit}x Affordable</span>
                              </span>
                              <div className="text-2xs text-fg-muted font-medium">
                                Yields {tier.totalValuePurchasedStr}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center text-xs font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-md">
                              0x (Not yet unlocked)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Column 4: Closeness & Progress / ETA */}
                      <div className="min-w-[180px] md:max-w-[220px] flex-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-fg-muted">
                            {tier.isUnlocked ? "To Next Multiple" : "Tier Progress"}
                          </span>
                          <span className="font-bold text-fg">
                            {tier.isUnlocked ? `${tier.nextHitProgressPct}%` : `${tier.progressPct}%`}
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              tier.isUnlocked
                                ? "bg-success"
                                : tier.isNextTarget
                                ? "bg-tone"
                                : "bg-fg-subtle"
                            }`}
                            style={{
                              width: `${tier.isUnlocked ? tier.nextHitProgressPct : tier.progressPct}%`,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-2xs text-fg-muted">
                          <span>
                            {tier.isUnlocked
                              ? `${tier.pointsToNextHit.toLocaleString()} BP to next`
                              : `${tier.neededPoints.toLocaleString()} BP needed`}
                          </span>
                          {tier.etaStr && (
                            <span className="font-semibold text-tone-fg">
                              {tier.etaStr}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {limited && <StoreDetails store={limited} showLimits />}
          </div>
        </div>
      </div>
    </div>
  );
}

// The tiers as dots along a line, cheapest first: ticked when the points cover
// one, highlighted when it's the next to reach.
export function TierTrack({ tiers, locked }: { tiers: CalculatedTier[]; locked: boolean }) {
  // Nothing can be bought while the store is locked, so no tier counts as affordable.
  const buyable = (tier: CalculatedTier) => tier.isUnlocked && !locked;
  const next = (tier: CalculatedTier) => tier.isNextTarget && !locked;

  return (
    <div className="relative flex items-center justify-between px-2 sm:px-6 overflow-x-auto py-2">
      {/* Connecting horizontal line */}
      {tiers.length > 1 && <div className="absolute left-6 right-6 top-5 h-0.5 bg-track z-0" />}

      {/* Milestone Dots */}
      {tiers.map((tier) => {
        return (
          <div
            key={tier.tierIndex}
            className="relative z-10 flex flex-col items-center group/dot"
            title={`Tier ${tier.tierIndex}: ${tier.rewardStr} for ${tier.points.toLocaleString()} BP (${tier.timesHit}x affordable)`}
          >
            {/* Dot icon */}
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-transform group-hover/dot:scale-115 ${
                buyable(tier)
                  ? "bg-success text-on-solid shadow-xs"
                  : next(tier)
                  ? "bg-tone text-on-solid ring-2 ring-tone/30 shadow-2xs"
                  : "bg-raised text-fg-subtle border-2 border-line-emphasis"
              }`}
            >
              {buyable(tier) ? (
                <CheckIcon className="w-3.5 h-3.5" strokeWidth={3} />
              ) : (
                tier.tierIndex
              )}
            </div>

            {/* Label under dot */}
            <div className="mt-1.5 flex flex-col items-center text-center">
              <span className="text-xs font-bold text-fg whitespace-nowrap">
                {tier.rewardStr}
              </span>
              <span className="text-2xs font-medium text-fg-subtle whitespace-nowrap">
                {tier.points >= 1000 ? `${(tier.points / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k` : tier.points} BP
              </span>
              {next(tier) && (
                <span className="text-3xs font-bold text-tone-fg whitespace-nowrap mt-0.5">
                  {tier.neededPoints.toLocaleString()} needed
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LockedChip() {
  return (
    <span className="inline-flex items-center text-xs font-semibold text-danger-strong bg-danger-soft px-2 py-0.5 rounded-md">
      Store locked
    </span>
  );
}

// Under the tiers: one quiet line on where the store stands and, when the
// card is open, the best buy and each limit.
export function StoreDetails({ store, showLimits = false }: { store: StoreInfo; showLimits?: boolean }) {
  const { settings } = useSettings();
  const bytes = (n: number) => bytesToString(n, settings.unitSystem);
  const { status } = store;
  const locked = status.state === "locked";
  const amount = (n: number | null) => <span className="font-semibold text-fg">{n != null ? bytes(n) : "—"}</span>;

  return (
    <div className="pt-3 mt-1 border-t border-line-strong space-y-3 text-xs">
      {/* Locked: how much download reopens it. Open: how much upload until it locks. */}
      <p className="text-fg-muted">
        {locked ? (
          <>Download {amount(store.reopenNow)} to reopen the store</>
        ) : (
          <>{amount(status.room)} upload until the store locks</>
        )}
      </p>
      {showLimits && !locked && <BestBuy plan={store.plan} bytes={bytes} />}
      {showLimits &&
        status.gates.map((gate) => <GateBars key={gate.kind} gate={gate} locked={locked} bytes={bytes} />)}
    </div>
  );
}

const shortPoints = (n: number) =>
  n >= 1000 ? `${(n / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k` : Math.floor(n).toLocaleString();

function BestBuy({ plan, bytes }: { plan: PurchasePlan | null; bytes: (n: number) => string }) {
  return (
    <div className="space-y-1.5">
      <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">Best Buy</span>
      {plan == null ? (
        <p className="font-bold text-fg">—</p>
      ) : plan.steps.length === 0 ? (
        <p className="text-fg-muted">Not enough points for the smallest tier</p>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          {plan.steps.map((step, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-tone-soft text-tone-fg ring-1 ring-tone-line"
            >
              {i === 0 && <span aria-hidden>★</span>}
              {step.count.toLocaleString()} × {bytes(step.tier.value)}
              <span className="font-medium opacity-75">· {shortPoints(step.count * step.tier.points)} BP</span>
            </span>
          ))}
          <span className="text-fg-muted">
            → <span className="font-bold text-fg">{bytes(plan.upload)}</span> for {Math.floor(plan.pointsSpent).toLocaleString()} BP
          </span>
        </div>
      )}
    </div>
  );
}

function GateBars({ gate, locked, bytes }: { gate: StoreGate; locked: boolean; bytes: (n: number) => string }) {
  // A bar over its limit is red once the store is locked, amber while
  // another condition still keeps it open.
  const overTone = locked ? "bg-danger" : "bg-warning";
  const heading = (rule: string) => (
    <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
      Store Limits <span className="font-medium normal-case tracking-normal">· {rule}</span>
    </span>
  );

  if (gate.kind === "buffer") {
    const { buffer, limit } = gate;
    return (
      <div className="space-y-1.5">
        {heading(`locks at ${bytes(limit)} of buffer`)}
        <LimitBar
          label="Buffer"
          current={buffer}
          limit={limit}
          value={buffer != null ? `${bytes(buffer)} of ${bytes(limit)}` : "—"}
          note={gate.blocking && buffer != null ? `${bytes(buffer - limit)} over` : null}
          over={gate.blocking}
          overTone={overTone}
        />
      </div>
    );
  }

  const { ratio, upload, ratioLimit, uploadLimit } = gate;
  return (
    <div className="space-y-1.5">
      {heading("locks when both are over")}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
        <LimitBar
          label="Ratio"
          current={ratio}
          limit={ratioLimit}
          value={ratio == null ? "—" : `${Number.isFinite(ratio) ? ratio.toFixed(2) : "∞"} of ${ratioLimit.toFixed(2)}`}
          overTone={overTone}
        />
        <LimitBar
          label="Upload"
          current={upload}
          limit={uploadLimit}
          value={upload != null ? `${bytes(upload)} of ${bytes(uploadLimit)}` : "—"}
          overTone={overTone}
        />
      </div>
    </div>
  );
}

// The progression card's label / bar / caption, for one limit.
function LimitBar({
  label,
  current,
  limit,
  value,
  note = null,
  over = current != null && current > limit,
  overTone,
}: {
  label: string;
  current: number | null;
  limit: number;
  value: string;
  note?: string | null;
  // Past the point where this limit counts against the store.
  over?: boolean;
  overTone: string;
}) {
  const pct = current != null ? (current / limit) * 100 : null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-fg-muted font-medium">{label}</span>
        <span className="font-bold text-fg">
          {pct == null ? "—" : Number.isFinite(pct) ? `${Math.round(pct)}%` : "Over"}
        </span>
      </div>
      <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
        {pct != null && (
          <div
            className={`h-full rounded-full transition-all duration-300 ${over ? overTone : "bg-tone"}`}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        )}
      </div>
      <div className="flex items-center justify-between text-2xs text-fg-muted">
        <span>{value}</span>
        {note && <span className="font-semibold">{note}</span>}
      </div>
    </div>
  );
}
