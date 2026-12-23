import { useMemo, type ReactNode } from "react";
import type { Tracker, TrackerStats } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { bytesToString } from "../../utils/format";
import {
  calculateReserveBuffer,
  getBestConversionRate,
  planPurchase,
  storeStatus,
  downloadToReopen,
  calculateTokensConversion,
} from "../../utils/bonusConversion";
import { uploadAsBuffer } from "../../utils/buffer";
import { BonusStoreCard } from "./BonusStoreCard";
import { BonusTierDrawerCard, StoreStatePill } from "./BonusTierDrawerCard";
import { StatSectionHeading } from "./StatSectionHeading";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";
import { TONE_CHIP, TONE_ICON } from "./tones";

const UPLOAD_ICON = "M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18";
const TOKENS_ICON =
  "M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z";

export interface BonusPointsSectionProps {
  tracker: Tracker;
  stats?: TrackerStats;
  currentUpload?: number | null;
  currentDownload?: number | null;
  // Buffer at the site's buffer ratio, which is also passed.
  currentBufferBytes?: number | null;
  bufferRatio: number;
  currentBonus?: number | null;
  prevBonus?: number | null;
  bonusDelta: {
    text: string;
    isPositive: boolean;
    isNegative: boolean;
  };
  // Fades the cards while they show the previous range's figures.
  dimClass?: string;
  // Makes the Bonus Points card a toggle for its line on the history chart.
  bonusChart?: ChartSelection;
  // Toggles for the lines of what the points would buy.
  redeemableChart?: ChartSelection;
  potentialUploadChart?: ChartSelection;
  redeemableTokensChart?: ChartSelection;
  potentialTokensChart?: ChartSelection;
}

export function BonusPointsSection({
  tracker,
  stats,
  currentUpload,
  currentDownload,
  currentBufferBytes,
  bufferRatio,
  currentBonus,
  prevBonus,
  bonusDelta,
  dimClass = "",
  bonusChart,
  redeemableChart,
  potentialUploadChart,
  redeemableTokensChart,
  potentialTokensChart,
}: BonusPointsSectionProps) {
  const { settings } = useSettings();
  const conversion = tracker.definition?.bonus_conversion;

  const uploadConversion = conversion?.upload;
  const tokensConversion = conversion?.tokens;

  // Daily earning velocity from stats delta
  const dailyEarning = useMemo(() => {
    if (!stats || !stats.start || !stats.end) return null;
    const durationMs = new Date(stats.end).getTime() - new Date(stats.start).getTime();
    const days = durationMs / (1000 * 60 * 60 * 24);
    if (days <= 0.1) return null;
    const bonusDeltaVal = stats.delta?.bonus_points;
    if (bonusDeltaVal == null || bonusDeltaVal <= 0) return null;
    const dailyBonus = bonusDeltaVal / days;
    return {
      dailyBonus,
      days,
    };
  }, [stats]);

  // Upload Conversion Calculations
  const uploadData = useMemo(() => {
    if (!uploadConversion) return null;

    const reserveBuffer = calculateReserveBuffer(currentBonus, uploadConversion);

    // The Redeemable card and the store card share one status and plan.
    const storeStats = { upload: currentUpload, download: currentDownload, buffer: currentBufferBytes };
    const status = storeStatus(uploadConversion.limits, bufferRatio, storeStats);
    const plan = planPurchase(currentBonus, uploadConversion, bufferRatio, storeStats);
    const store = {
      status,
      plan,
      reopenNow: downloadToReopen(uploadConversion.limits, bufferRatio, storeStats),
    };

    return {
      reserveBuffer,
      status,
      plan,
      store,
    };
  }, [uploadConversion, currentBonus, currentBufferBytes, currentUpload, currentDownload, bufferRatio]);

  // Upload and tokens per point at the best tier, for the per-day figures.
  const bestUploadRate = getBestConversionRate(uploadConversion);
  const bestTokenRate = getBestConversionRate(tokensConversion);

  // Tokens Conversion Calculations (e.g. OPS)
  const tokensData = useMemo(() => {
    if (!tokensConversion) return null;

    const tokenCalc = calculateTokensConversion(currentBonus, tokensConversion);

    return {
      tokenCalc,
    };
  }, [tokensConversion, currentBonus]);

  if (!uploadConversion && !tokensConversion) {
    return null;
  }

  return (
    // Everything here is in the bonus points colour unless it says otherwise.
    <section className="space-y-3 pt-2 tone-bonus-points">
      <StatSectionHeading
        title="Bonus Point Economics"
        tone="tinted"
        icon={
          <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
          </svg>
        }
      />

      {/* Both rewards: they spend the same points, so the balance shows once */}
      {uploadConversion && uploadData && tokensConversion && tokensData && (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 md:grid-cols-3 gap-2.5 ${dimClass}`}>
            <BonusPointsCard
              chart={bonusChart}
              currentBonus={currentBonus}
              prevBonus={prevBonus}
              bonusDelta={bonusDelta}
            />

            <RewardCard
              title="Upload"
              toneClass="tone-upload"
              iconPath={UPLOAD_ICON}
              pill={<StoreStatePill state={uploadData.status.state} />}
              note={uploadConversion.note}
            >
              <RewardFigure
                label="Now"
                chartLabel="Redeemable Upload"
                chart={redeemableChart}
                toneClass="tone-redeemable"
                hint="Upload you can buy right now with your current points, within the store's limits"
                value={uploadData.plan != null ? bytesToString(uploadData.plan.upload, settings.unitSystem) : "—"}
                caption={uploadData.status.state === "locked" ? "store locked" : "buyable today"}
              />
              <RewardFigure
                label="Potential"
                chartLabel="Potential Upload"
                chart={potentialUploadChart}
                toneClass="tone-potential-upload"
                hint={`Upload if all points are converted at the best tier rate, worth ${bytesToString(
                  uploadAsBuffer(uploadData.reserveBuffer, bufferRatio),
                  settings.unitSystem
                )} of buffer at a ${bufferRatio.toFixed(2)} buffer ratio`}
                value={bytesToString(uploadData.reserveBuffer, settings.unitSystem)}
                caption={
                  dailyEarning && bestUploadRate > 0
                    ? `~+${bytesToString(Math.round(dailyEarning.dailyBonus * bestUploadRate), settings.unitSystem)}/day`
                    : "at the best rate"
                }
              />
            </RewardCard>

            <RewardCard title="Tokens" toneClass="tone-tokens" iconPath={TOKENS_ICON} note={tokensConversion.note}>
              <RewardFigure
                label="Now"
                chartLabel="Redeemable Tokens"
                chart={redeemableTokensChart}
                toneClass="tone-redeemable-tokens"
                hint="Tokens you can buy right now with your current points"
                value={tokensData.tokenCalc.currentTokens.toLocaleString()}
                caption="buyable today"
              />
              <RewardFigure
                label="Potential"
                chartLabel="Potential Tokens"
                chart={potentialTokensChart}
                toneClass="tone-potential-tokens"
                hint="Tokens if all points are converted at the best tier rate"
                value={tokensData.tokenCalc.totalTokens.toLocaleString()}
                caption={
                  dailyEarning && bestTokenRate > 0
                    ? `~+${(dailyEarning.dailyBonus * bestTokenRate).toFixed(1)}/day`
                    : "at the best rate"
                }
              />
            </RewardCard>
          </div>

          <BonusStoreCard
            currentBonus={currentBonus}
            dailyBonus={dailyEarning?.dailyBonus}
            rewards={[
              {
                type: "upload",
                title: "Upload",
                toneClass: "tone-upload",
                iconPath: UPLOAD_ICON,
                target: uploadConversion,
                store: uploadData.store,
              },
              {
                type: "tokens",
                title: "Tokens",
                toneClass: "tone-tokens",
                iconPath: TOKENS_ICON,
                target: tokensConversion,
              },
            ]}
          />
        </div>
      )}

      {/* Upload Conversion Grid */}
      {uploadConversion && uploadData && !tokensConversion && (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${dimClass}`}>
            {/* 1. Current Bonus Points, which also toggles its line on the history chart */}
            <BonusPointsCard
              chart={bonusChart}
              currentBonus={currentBonus}
              prevBonus={prevBonus}
              bonusDelta={bonusDelta}
              note={uploadConversion.note}
            />

            {/* 2. Redeemable Now, which toggles its line on the history chart */}
            <div
              {...selectableProps(redeemableChart, "Redeemable Upload")}
              className={`flex-1 min-w-[200px] tone-redeemable bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(redeemableChart)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6H2.25m0 0v10.5m0-10.5h19.5m0 0v10.5m0-10.5h.75a.75.75 0 0 1 .75.75v.75m0 9a60.07 60.07 0 0 0-15.797 2.101c-.727.198-1.453-.342-1.453-1.096V15M6.75 9.75a.75.75 0 0 1 .75-.75h9a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-.75.75h-9a.75.75 0 0 1-.75-.75v-4.5Z" />
                    </svg>
                  </div>
                  <span
                    className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate"
                    title="Upload you can buy right now with your current points, within the store's limits"
                  >
                    Redeemable Now
                  </span>
                </div>
                <StoreStatePill state={uploadData.status.state} />
              </div>

              <div className="flex items-baseline justify-between gap-2 pl-0.5">
                <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none">
                  {uploadData.plan != null ? bytesToString(uploadData.plan.upload, settings.unitSystem) : "—"}
                </span>
              </div>
            </div>

            {/* 3. Potential Upload, which toggles its line on the history chart */}
            <div
              {...selectableProps(potentialUploadChart, "Potential Upload")}
              className={`flex-1 min-w-[200px] tone-potential-upload bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(potentialUploadChart)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d={UPLOAD_ICON} />
                    </svg>
                  </div>
                  <span
                    className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate"
                    title={`Upload if all points are converted at the best tier rate, worth ${bytesToString(
                      uploadAsBuffer(uploadData.reserveBuffer, bufferRatio),
                      settings.unitSystem
                    )} of buffer at a ${bufferRatio.toFixed(2)} buffer ratio`}
                  >
                    Potential Upload
                  </span>
                </div>
                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 ${TONE_CHIP}`}>
                  Best Tier
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pl-0.5">
                <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none">
                  {bytesToString(uploadData.reserveBuffer, settings.unitSystem)}
                </span>
                <span className="text-2xs text-fg-subtle font-medium truncate max-w-[150px]">
                  {dailyEarning && bestUploadRate > 0 ? (
                    <span title={`~+${bytesToString(Math.round(dailyEarning.dailyBonus * bestUploadRate), settings.unitSystem)}/day (+${Math.round(dailyEarning.dailyBonus).toLocaleString()} BP)`}>
                      ~+{bytesToString(Math.round(dailyEarning.dailyBonus * bestUploadRate), settings.unitSystem)}/day
                    </span>
                  ) : (
                    <span>Optimal rate</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Dedicated Exchange Rates & Tier Drawer Card */}
          <BonusTierDrawerCard
            currentBonus={currentBonus}
            target={uploadConversion}
            targetType="upload"
            dailyBonus={dailyEarning?.dailyBonus}
            store={uploadData.store}
          />
        </div>
      )}

      {/* Tokens Conversion Grid (e.g. OPS) */}
      {tokensConversion && tokensData && !uploadConversion && (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${dimClass}`}>
            {/* 1. Current Bonus Points, which also toggles its line on the history chart */}
            <BonusPointsCard
              chart={bonusChart}
              currentBonus={currentBonus}
              prevBonus={prevBonus}
              bonusDelta={bonusDelta}
              note={tokensConversion.note}
            />

            {/* 2. Current Redeemable Tokens, which toggles its line on the history chart */}
            <div
              {...selectableProps(redeemableTokensChart, "Redeemable Tokens")}
              className={`flex-1 min-w-[200px] tone-redeemable-tokens bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(redeemableTokensChart)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d={TOKENS_ICON} />
                    </svg>
                  </div>
                  <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate">
                    Redeemable Now
                  </span>
                </div>
                <StoreStatePill state="unlimited" />
              </div>

              <div className="flex items-baseline justify-between gap-2 pl-0.5">
                <span className="text-base sm:text-lg font-black text-tone-fg tracking-tight leading-none">
                  {tokensData.tokenCalc.currentTokens.toLocaleString()} tokens
                </span>
              </div>
            </div>

            {/* 3. Total Potential Tokens, which toggles its line on the history chart */}
            <div
              {...selectableProps(potentialTokensChart, "Potential Tokens")}
              className={`flex-1 min-w-[200px] tone-potential-tokens bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(potentialTokensChart)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d={TOKENS_ICON} />
                    </svg>
                  </div>
                  <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate">
                    Potential Tokens
                  </span>
                </div>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 bg-muted text-fg-muted">
                  Best Tier
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pl-0.5">
                <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none">
                  {tokensData.tokenCalc.totalTokens.toLocaleString()} tokens
                </span>
                <span className="text-2xs text-fg-subtle font-medium truncate max-w-[150px]">
                  {dailyEarning && bestTokenRate > 0 ? (
                    <span title={`~+${(dailyEarning.dailyBonus * bestTokenRate).toFixed(1)} tokens/day (+${Math.round(dailyEarning.dailyBonus).toLocaleString()} BP)`}>
                      ~+{(dailyEarning.dailyBonus * bestTokenRate).toFixed(1)} tokens/day
                    </span>
                  ) : (
                    <span>Optimal rate</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Dedicated Exchange Rates & Tier Drawer Card */}
          <BonusTierDrawerCard
            currentBonus={currentBonus}
            target={tokensConversion}
            targetType="tokens"
            dailyBonus={dailyEarning?.dailyBonus}
          />
        </div>
      )}
    </section>
  );
}

// The points balance, its change over the range, and the site's note on its
// store. Also toggles the points line on the history chart.
function BonusPointsCard({
  chart,
  currentBonus,
  prevBonus,
  bonusDelta,
  note,
}: {
  chart?: ChartSelection;
  currentBonus?: number | null;
  prevBonus?: number | null;
  bonusDelta: BonusPointsSectionProps["bonusDelta"];
  note?: string;
}) {
  return (
    <div
      {...selectableProps(chart, "Bonus Points")}
      className={`flex-1 min-w-[200px] bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(chart)}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
            </svg>
          </div>
          <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate">
            Bonus Points
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 ${
            bonusDelta.isPositive
              ? TONE_CHIP
              : bonusDelta.isNegative
              ? "bg-danger-soft text-danger-strong ring-1 ring-danger-line"
              : "bg-muted text-fg-muted"
          }`}
        >
          {bonusDelta.isPositive && "↑"}
          {bonusDelta.isNegative && "↓"}
          {bonusDelta.text}
        </span>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2 pl-0.5">
          <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none">
            {currentBonus != null ? currentBonus.toLocaleString() : "—"}
          </span>
          {prevBonus != null && (
            <span className="text-2xs text-fg-subtle font-medium whitespace-nowrap">
              Prev: {prevBonus.toLocaleString()}
            </span>
          )}
        </div>
        {note && (
          <p className="text-2xs text-fg-muted mt-1.5 pl-0.5 leading-normal flex items-start gap-1">
            <span className="text-fg-subtle shrink-0 mt-0.5">ℹ</span>
            <span className="break-words">{note}</span>
          </p>
        )}
      </div>
    </div>
  );
}

// One thing the points can buy, when the store sells more than one. Its
// figures are the chart toggles, not the card.
function RewardCard({
  title,
  toneClass,
  iconPath,
  pill,
  note,
  children,
}: {
  title: string;
  toneClass: string;
  iconPath: string;
  pill?: ReactNode;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 bg-surface border border-line rounded-xl p-3 shadow-xs flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`${toneClass} w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
            </svg>
          </div>
          <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate">{title}</span>
        </div>
        {pill}
      </div>
      <div className="grid grid-cols-2 gap-1.5">{children}</div>
      {note && (
        <p className="text-2xs text-fg-muted pl-0.5 leading-normal flex items-start gap-1">
          <span className="text-fg-subtle shrink-0 mt-0.5">ℹ</span>
          <span className="break-words min-w-0">{note}</span>
        </p>
      )}
    </div>
  );
}

// A figure in a RewardCard, with a dot in the colour of its chart line.
function RewardFigure({
  label,
  chartLabel,
  chart,
  toneClass,
  hint,
  value,
  caption,
}: {
  label: string;
  chartLabel: string;
  chart?: ChartSelection;
  toneClass: string;
  hint: string;
  value: string;
  caption: string;
}) {
  return (
    <div
      {...selectableProps(chart, chartLabel)}
      className={`${toneClass} min-w-0 rounded-lg border border-transparent px-2 py-1.5 transition-all flex flex-col gap-1 ${chart ? "hover:bg-raised" : ""} ${selectableClass(chart)}`}
    >
      <span className="flex items-center gap-1.5 text-2xs font-medium text-fg-muted" title={hint}>
        <span className="w-1.5 h-1.5 rounded-full bg-tone shrink-0" aria-hidden />
        {label}
      </span>
      <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none whitespace-nowrap">{value}</span>
      <span className="text-2xs text-fg-subtle font-medium truncate">{caption}</span>
    </div>
  );
}
