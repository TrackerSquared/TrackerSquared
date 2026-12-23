import { useId, useState } from "react";
import type { BonusConversionTarget } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { calculateTierBreakdowns, type CalculatedTier } from "../../utils/bonusTierCalculator";
import { ChevronDownIcon } from "../ui/icons";
import { LockedChip, StoreDetails, StoreStatePill, TierTrack, type StoreInfo } from "./BonusTierDrawerCard";
import { TONE_ICON } from "./tones";

interface StoreReward {
  type: "upload" | "tokens";
  title: string;
  toneClass: string;
  iconPath: string;
  target: BonusConversionTarget;
  // Whether the store sells this now and what to buy. Tokens have neither.
  store?: StoreInfo;
}

interface BonusStoreCardProps {
  currentBonus?: number | null;
  dailyBonus?: number | null;
  rewards: StoreReward[];
}

// One store for several rewards bought with the same points: a track of tiers
// for each, opening to every tier in full. BonusTierDrawerCard is the card for
// a store with a single reward.
export function BonusStoreCard({ currentBonus, dailyBonus, rewards }: BonusStoreCardProps) {
  const { settings } = useSettings();
  const [isExpanded, setIsExpanded] = useState(false);
  const contentId = useId();

  const lanes = rewards.flatMap((reward) => {
    const summary = calculateTierBreakdowns(currentBonus, reward.target, reward.type, dailyBonus, settings.unitSystem);
    if (!summary) return [];
    // A store with no limits shows just as it would without them.
    const limited = reward.store && reward.store.status.state !== "unlimited" ? reward.store : null;
    return [{ ...reward, summary, limited, locked: limited?.status.state === "locked" }];
  });

  if (lanes.length === 0) return null;

  return (
    <div
      onClick={() => setIsExpanded((prev) => !prev)}
      title={isExpanded ? "Click to collapse tier breakdown" : "Click to view tier breakdown"}
      className="bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl shadow-xs hover:shadow-md transition-all duration-300 cursor-pointer select-none group"
    >
      {/* No onClick of its own: its clicks, keyboard ones included, bubble to the card. */}
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        className="w-full p-4 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-focus"
      >
        <span className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
            </svg>
          </span>
          <span className="text-xs font-bold text-fg-muted uppercase tracking-wider">Bonus Store</span>
        </span>
        <span className="flex items-center gap-3 text-xs font-medium text-fg-muted">
          {lanes.length > 1 && "Spend on either"}
          <ChevronDownIcon
            className={`w-4 h-4 group-hover:text-fg-secondary transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}
            strokeWidth={2.5}
          />
        </span>
      </button>

      <div id={contentId} className="px-4 pb-2">
        {/* Closed: a track of tiers per reward */}
        <div
          aria-hidden={isExpanded}
          className={`grid transition-[grid-template-rows,opacity] duration-250 ease-in-out ${
            !isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden min-w-0">
            {lanes.map((lane) => (
              <div key={lane.type} className={`${lane.toneClass} py-3 border-t border-line-strong`}>
                <div className="grid grid-cols-1 md:grid-cols-[13rem_minmax(0,1fr)] gap-x-6 gap-y-2 items-center">
                  <LaneTitle lane={lane} rate={`${lane.summary.bestRateStr} ${lane.summary.bestRateUnit}`} />
                  <TierTrack tiers={lane.summary.tiers} locked={lane.locked} />
                </div>
                {lane.limited && <StoreDetails store={lane.limited} />}
              </div>
            ))}
          </div>
        </div>

        {/* Open: every tier, grouped by reward */}
        <div
          aria-hidden={!isExpanded}
          className={`grid transition-[grid-template-rows,opacity] duration-350 ease-out ${
            isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden min-w-0">
            {lanes.map((lane) => (
              <div key={lane.type} className={`${lane.toneClass} py-3 border-t border-line-strong space-y-2`}>
                <LaneTitle lane={lane} rate={`${lane.summary.bestRateStr} ${lane.summary.bestRateUnit}`} />
                {lane.summary.tiers.map((tier, idx) => (
                  <div
                    key={tier.tierIndex}
                    className={isExpanded ? "animate-float-down" : ""}
                    style={{ animationDelay: `${idx * 65}ms` }}
                  >
                    <TierRow tier={tier} locked={lane.locked} onlyTier={lane.summary.totalTiers === 1} />
                  </div>
                ))}
                {lane.limited && <StoreDetails store={lane.limited} showLimits />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function LaneTitle({
  lane,
  rate,
}: {
  lane: Pick<StoreReward, "title" | "iconPath"> & { limited: StoreInfo | null };
  rate: string;
}) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d={lane.iconPath} />
        </svg>
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-fg">{lane.title}</h3>
          {lane.limited && <StoreStatePill state={lane.limited.status.state} />}
        </div>
        <p className="text-2xs text-fg-muted">Best rate {rate}</p>
      </div>
    </div>
  );
}

// One tier on one line: what it costs, its rate, how many the points cover and
// how close the next one is.
function TierRow({ tier, locked, onlyTier }: { tier: CalculatedTier; locked: boolean; onlyTier: boolean }) {
  const pct = tier.isUnlocked ? tier.nextHitProgressPct : tier.progressPct;
  return (
    <div className="bg-well rounded-xl p-3 border border-line shadow-2xs grid grid-cols-2 md:grid-cols-4 gap-3 items-center">
      <div>
        <div className="text-base font-black text-fg tracking-tight">{tier.rewardStr}</div>
        <div className="text-xs font-semibold text-fg-muted">{tier.points.toLocaleString()} BP</div>
      </div>

      <div>
        <div className="text-sm font-bold text-fg">
          {tier.rateStr} <span className="text-xs font-normal text-fg-subtle">{tier.rateUnit}</span>
        </div>
        {!onlyTier && (
          <div className="text-xs">
            {tier.isBestRate && <span className="font-semibold text-tone-fg">★ Best rate </span>}
            {tier.efficiencyPct > 0 ? (
              <span className="font-semibold text-success-fg">+{tier.efficiencyPct}%</span>
            ) : (
              !tier.isBestRate && <span className="font-medium text-fg-subtle">Base rate</span>
            )}
          </div>
        )}
      </div>

      <div>
        {locked ? (
          <LockedChip />
        ) : tier.isUnlocked ? (
          <>
            <span className="inline-flex items-center text-xs font-bold text-success-strong bg-success-soft px-2 py-0.5 rounded-md ring-1 ring-success/20">
              {tier.timesHit.toLocaleString()}x affordable
            </span>
            <div className="text-2xs text-fg-muted font-medium mt-1">Yields {tier.totalValuePurchasedStr}</div>
          </>
        ) : (
          <span className="inline-flex items-center text-xs font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-md">
            Not yet affordable
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              tier.isUnlocked ? "bg-success" : tier.isNextTarget ? "bg-tone" : "bg-fg-subtle"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-2xs text-fg-muted">
          <span>
            {tier.isUnlocked
              ? `${tier.pointsToNextHit.toLocaleString()} BP to next`
              : `${tier.neededPoints.toLocaleString()} BP needed`}
          </span>
          {tier.etaStr && <span className="font-semibold text-tone-fg">{tier.etaStr}</span>}
        </div>
      </div>
    </div>
  );
}
