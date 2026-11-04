import { useState } from "react";
import type { BonusConversionTarget } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { calculateTierBreakdowns } from "../../utils/bonusTierCalculator";

interface BonusTierDrawerCardProps {
  currentBonus?: number | null;
  target?: BonusConversionTarget;
  targetType: "upload" | "tokens";
  dailyBonus?: number | null;
}

export function BonusTierDrawerCard({
  currentBonus,
  target,
  targetType,
  dailyBonus,
}: BonusTierDrawerCardProps) {
  const { settings } = useSettings();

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
      <div className="bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-4 shadow-2xs hover:shadow-xs transition-all space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/40 flex items-center justify-center shrink-0 shadow-2xs">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
              </svg>
            </div>
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Bonus Exchange Rate
            </h3>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            <span>Rate: </span>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {singleTier.rateStr} {singleTier.rateUnit}
            </span>
          </div>
        </div>

        {/* Stats Content without dots */}
        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/50">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-xl p-3.5 sm:p-4 border border-slate-200/70 dark:border-slate-800 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
            {/* Column 1: Exchange Item & Cost */}
            <div className="min-w-[150px] space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Exchange Item
              </span>
              <div className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {singleTier.rewardStr}
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {singleTier.points.toLocaleString()} BP
              </div>
            </div>

            {/* Column 2: Effective Rate */}
            <div className="min-w-[140px] space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Effective Rate
              </span>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {singleTier.rateStr}{" "}
                <span className="text-xs font-normal text-slate-400">{singleTier.rateUnit}</span>
              </div>
              <div className="text-xs text-slate-400 font-medium">Standard Rate</div>
            </div>

            {/* Column 3: Purchasable Balance */}
            <div className="min-w-[140px] space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Purchasable Balance
              </span>
              <div>
                {singleTier.isUnlocked ? (
                  <div className="space-y-0.5">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md ring-1 ring-emerald-500/20">
                      <span>{singleTier.timesHit}x Affordable</span>
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      Yields {singleTier.totalValuePurchasedStr}
                    </div>
                  </div>
                ) : (
                  <span className="inline-flex items-center text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                    0x (Not yet unlocked)
                  </span>
                )}
              </div>
            </div>

            {/* Column 4: Closeness & Progress */}
            <div className="min-w-[180px] md:max-w-[220px] flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  {singleTier.isUnlocked ? "To Next Multiple" : "Tier Progress"}
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {singleTier.isUnlocked
                    ? `${singleTier.nextHitProgressPct}%`
                    : `${singleTier.progressPct}%`}
                </span>
              </div>

              <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    singleTier.isUnlocked ? "bg-emerald-500" : "bg-amber-500"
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

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {singleTier.isUnlocked
                    ? `${singleTier.pointsToNextHit.toLocaleString()} BP to next`
                    : `${singleTier.neededPoints.toLocaleString()} BP needed`}
                </span>
                {singleTier.etaStr && (
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    {singleTier.etaStr}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Multi-Tier View: Entire widget is clickable to expand/collapse, simple arrow in top right
  return (
    <div
      onClick={() => setIsExpanded((prev) => !prev)}
      className="bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-4 shadow-2xs hover:shadow-xs transition-all duration-300 space-y-3.5 cursor-pointer select-none group"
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
          <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/40 flex items-center justify-center shrink-0 shadow-2xs">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
            </svg>
          </div>
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Bonus Exchange Rates
          </h3>
        </div>

        {/* Right: Best Rate & Simple Chevron Arrow */}
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            <span>Best Rate: </span>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {bestRateStr} {bestRateUnit}
            </span>
          </div>

          <div className="text-slate-400 dark:text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-colors p-0.5">
            <svg
              className={`w-4 h-4 transition-transform duration-200 ${
                isExpanded ? "rotate-180" : ""
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.5"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
            </svg>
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
          <div className="pt-2 pb-1 border-t border-slate-200/60 dark:border-slate-700/50">
            <div className="relative flex items-center justify-between px-2 sm:px-6 overflow-x-auto py-2">
              {/* Connecting horizontal line */}
              <div className="absolute left-6 right-6 top-5 h-0.5 bg-slate-200 dark:bg-slate-700 z-0" />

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
                        tier.isUnlocked
                          ? "bg-emerald-500 text-white shadow-xs"
                          : tier.isNextTarget
                          ? "bg-amber-500 text-white ring-2 ring-amber-500/30 shadow-2xs"
                          : "bg-white dark:bg-slate-800 text-slate-400 border-2 border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {tier.isUnlocked ? (
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      ) : (
                        tier.tierIndex
                      )}
                    </div>

                    {/* Label under dot */}
                    <div className="mt-1.5 flex flex-col items-center text-center">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {tier.rewardStr}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                        {tier.points >= 1000 ? `${(tier.points / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k` : tier.points} BP
                      </span>
                      {tier.isNextTarget && (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap mt-0.5">
                          {tier.neededPoints.toLocaleString()} needed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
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
          <div className="pt-3 border-t border-slate-200/60 dark:border-slate-700/50 space-y-3">
            <div className="relative pl-7 sm:pl-9 space-y-3.5">
              {/* Connected Vertical Timeline Track */}
              <div
                className={`absolute left-3 sm:left-4 top-4 bottom-4 w-0.5 bg-slate-200 dark:bg-slate-700 z-0 ${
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
                        tier.isUnlocked
                          ? "bg-emerald-500 text-white shadow-xs"
                          : tier.isNextTarget
                          ? "bg-amber-500 text-white ring-2 ring-amber-500/30 shadow-2xs"
                          : "bg-white dark:bg-slate-800 text-slate-400 border-2 border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {tier.isUnlocked ? (
                        <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      ) : (
                        tier.tierIndex
                      )}
                    </div>

                    {/* Tier Row Card */}
                    <div className="flex-1 bg-white/80 dark:bg-slate-900/80 rounded-xl p-3.5 sm:p-4 border border-slate-200/70 dark:border-slate-800 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                      {/* Column 1: Tier Identity & Reward */}
                      <div className="min-w-[150px] space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Tier {tier.tierIndex}
                          </span>
                          {tier.isBestRate && (
                            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.2 rounded ring-1 ring-amber-500/20">
                              ★ Best Rate
                            </span>
                          )}
                        </div>
                        <div className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                          {tier.rewardStr}
                        </div>
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {tier.points.toLocaleString()} BP
                        </div>
                      </div>

                      {/* Column 2: Rate & Efficiency */}
                      <div className="min-w-[140px] space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Effective Rate
                        </span>
                        <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          {tier.rateStr} <span className="text-xs font-normal text-slate-400">{tier.rateUnit}</span>
                        </div>
                        <div className="text-xs">
                          {tier.efficiencyPct > 0 ? (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              +{tier.efficiencyPct}% vs Base Tier
                            </span>
                          ) : (
                            <span className="font-medium text-slate-400">Baseline Rate</span>
                          )}
                        </div>
                      </div>

                      {/* Column 3: Times Hit / Affordable */}
                      <div className="min-w-[140px] space-y-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Purchasable Balance
                        </span>
                        <div>
                          {tier.isUnlocked ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md ring-1 ring-emerald-500/20">
                                <span>{tier.timesHit}x Affordable</span>
                              </span>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                Yields {tier.totalValuePurchasedStr}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                              0x (Not yet unlocked)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Column 4: Closeness & Progress / ETA */}
                      <div className="min-w-[180px] md:max-w-[220px] flex-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-500 dark:text-slate-400">
                            {tier.isUnlocked ? "To Next Multiple" : "Tier Progress"}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {tier.isUnlocked ? `${tier.nextHitProgressPct}%` : `${tier.progressPct}%`}
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              tier.isUnlocked
                                ? "bg-emerald-500"
                                : tier.isNextTarget
                                ? "bg-amber-500"
                                : "bg-slate-400 dark:bg-slate-600"
                            }`}
                            style={{
                              width: `${tier.isUnlocked ? tier.nextHitProgressPct : tier.progressPct}%`,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>
                            {tier.isUnlocked
                              ? `${tier.pointsToNextHit.toLocaleString()} BP to next`
                              : `${tier.neededPoints.toLocaleString()} BP needed`}
                          </span>
                          {tier.etaStr && (
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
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
          </div>
        </div>
      </div>
    </div>
  );
}
