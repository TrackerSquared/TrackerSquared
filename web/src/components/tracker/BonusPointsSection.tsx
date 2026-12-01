import { useMemo } from "react";
import type { Tracker, TrackerStats } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { bytesToString, formatRatio } from "../../utils/format";
import {
  checkExchangeLimits,
  calculateReserveBuffer,
  calculateRedeemableBonus,
  calculateTokensConversion,
  getNextTierProgress,
} from "../../utils/bonusConversion";
import { uploadAsBuffer } from "../../utils/buffer";
import { BonusTierDrawerCard } from "./BonusTierDrawerCard";
import { StatSectionHeading } from "./StatSectionHeading";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";
import { TONE_CHIP, TONE_ICON } from "./tones";
import { metricColor } from "../../utils/metricColors";
import { toneStyle } from "../../utils/theme";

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

  const { text: currentRatioStr } = formatRatio(currentUpload, currentDownload);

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

    const limitsCheck = checkExchangeLimits(
      {
        upload: currentUpload,
        download: currentDownload,
        buffer: currentBufferBytes,
      },
      uploadConversion.limits,
      bufferRatio
    );

    const redeemableBytes = calculateRedeemableBonus(
      currentBonus,
      uploadConversion,
      bufferRatio,
      {
        upload: currentUpload,
        download: currentDownload,
        buffer: currentBufferBytes,
      }
    );

    const nextTier = getNextTierProgress(currentBonus, uploadConversion);

    return {
      reserveBuffer,
      limitsCheck,
      redeemableBytes,
      nextTier,
    };
  }, [uploadConversion, currentBonus, currentBufferBytes, currentUpload, currentDownload, bufferRatio]);

  // Best tier & rate for Upload
  const bestUploadTier = useMemo(() => {
    if (!uploadConversion?.tiers || uploadConversion.tiers.length === 0) return null;
    let best = uploadConversion.tiers[0];
    let bestRate = best.value / best.points;
    for (const tier of uploadConversion.tiers) {
      const rate = tier.value / tier.points;
      if (rate > bestRate) {
        bestRate = rate;
        best = tier;
      }
    }
    return best;
  }, [uploadConversion]);

  // Tokens Conversion Calculations (e.g. OPS)
  const tokensData = useMemo(() => {
    if (!tokensConversion) return null;

    const tokenCalc = calculateTokensConversion(currentBonus, tokensConversion);
    const nextTier = getNextTierProgress(currentBonus, tokensConversion);

    return {
      tokenCalc,
      nextTier,
    };
  }, [tokensConversion, currentBonus]);

  const bestTokenTier = useMemo(() => {
    if (!tokensConversion?.tiers || tokensConversion.tiers.length === 0) return null;
    let best = tokensConversion.tiers[0];
    let bestRate = best.value / best.points;
    for (const tier of tokensConversion.tiers) {
      const rate = tier.value / tier.points;
      if (rate > bestRate) {
        bestRate = rate;
        best = tier;
      }
    }
    return best;
  }, [tokensConversion]);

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

      {/* Upload Conversion Grid */}
      {uploadConversion && uploadData && (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${dimClass}`}>
            {/* 1. Current Bonus Points, which also toggles its line on the history chart */}
            <div
              {...selectableProps(bonusChart, "Bonus Points")}
              className={`flex-1 min-w-[200px] bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(bonusChart)}`}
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
                {uploadConversion.note && (
                  <p className="text-2xs text-fg-muted mt-1.5 pl-0.5 leading-normal flex items-start gap-1">
                    <span className="text-fg-subtle shrink-0 mt-0.5">ℹ</span>
                    <span className="break-words">{uploadConversion.note}</span>
                  </p>
                )}
              </div>
            </div>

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
                <span
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 ${
                    uploadData.limitsCheck.isBlocked
                      ? "bg-danger-soft text-danger-strong ring-1 ring-danger/20"
                      : "bg-success-soft text-success-strong ring-1 ring-success/20"
                  }`}
                >
                  {uploadData.limitsCheck.isBlocked ? "Capped" : "Liquid"}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pl-0.5">
                <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none">
                  {uploadData.redeemableBytes != null ? bytesToString(uploadData.redeemableBytes, settings.unitSystem) : "—"}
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
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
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
                  {dailyEarning && bestUploadTier ? (
                    <span title={`~+${bytesToString(Math.round(dailyEarning.dailyBonus * (bestUploadTier.value / bestUploadTier.points)), settings.unitSystem)}/day (+${Math.round(dailyEarning.dailyBonus).toLocaleString()} BP)`}>
                      ~+{bytesToString(Math.round(dailyEarning.dailyBonus * (bestUploadTier.value / bestUploadTier.points)), settings.unitSystem)}/day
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
          />

          {/* Limit Progress / Status Cards (if rules exist) */}
          {uploadConversion.limits && (
            <div className="bg-surface hover:bg-raised rounded-xl border border-line hover:border-line-emphasis p-4 shadow-xs hover:shadow-md transition-all">
              {/* Max Buffer Limit (e.g. LST 10 TiB) */}
              {uploadConversion.limits.max_buffer != null && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-fg-secondary">
                      <span>BON Store Buffer Limit</span>
                      <span className="font-mono text-fg-subtle font-normal">
                        ({bytesToString(uploadConversion.limits.max_buffer, settings.unitSystem)} cap)
                      </span>
                    </div>
                    <span
                      className={`font-semibold px-2 py-0.5 rounded-md text-2xs ${
                        uploadData.limitsCheck.isBufferCapped
                          ? "bg-danger-soft text-danger-strong"
                          : "bg-accent-soft text-accent-strong"
                      }`}
                    >
                      {uploadData.limitsCheck.isBufferCapped
                        ? `Above Buffer Limit (+${bytesToString(uploadData.limitsCheck.bufferOverAmount ?? 0, settings.unitSystem)})`
                        : `Until Buffer Limit: ${bytesToString(uploadData.limitsCheck.bufferHeadroom ?? 0, settings.unitSystem)}`}
                    </span>
                  </div>
                  {/* Headroom Progress Bar */}
                  <div className="w-full bg-track h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        uploadData.limitsCheck.isBufferCapped ? "bg-danger" : "bg-tone"
                      }`}
                      style={{
                        ...toneStyle(metricColor("buffer")),
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            ((currentBufferBytes ?? 0) / uploadConversion.limits.max_buffer) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-2xs text-fg-muted leading-tight">
                    {uploadConversion.note
                      ? uploadConversion.note
                      : uploadData.limitsCheck.isBufferCapped
                      ? "You already have enough buffer. Upload exchange items in the store cannot be purchased until buffer drops below the limit."
                      : `Upload credit purchases in the store are permitted until your buffer reaches the ${bytesToString(
                          uploadConversion.limits.max_buffer,
                          settings.unitSystem
                        )} limit.`}
                  </p>
                </div>
              )}

              {/* Ratio + Upload Gate (e.g. Retroflix: ratio > 3.0 & upload > 250 GiB) */}
              {uploadConversion.limits.ratio_above != null && uploadConversion.limits.upload_above != null && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-fg-secondary">
                      Bonus Exchange Eligibility Gate
                    </span>
                    <span
                      className={`font-semibold px-2 py-0.5 rounded-md text-2xs ${
                        uploadData.limitsCheck.isRatioBlocked
                          ? "bg-danger-soft text-danger-strong"
                          : "bg-success-soft text-success-strong"
                      }`}
                    >
                      {uploadData.limitsCheck.isRatioBlocked ? "Exchange Locked" : "Eligible for Exchange"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-fg-muted">
                    <div className="flex items-center justify-between bg-well px-2.5 py-1.5 rounded-lg border border-line">
                      <span>Ratio Threshold (&gt; {uploadConversion.limits.ratio_above}):</span>
                      <span className={`font-bold ${uploadData.limitsCheck.isRatioAbove ? "text-warning-fg" : "text-success-fg"}`}>
                        {currentRatioStr} {uploadData.limitsCheck.isRatioAbove ? "(Met)" : "(Below)"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-well px-2.5 py-1.5 rounded-lg border border-line">
                      <span>Upload Threshold (&gt; {bytesToString(uploadConversion.limits.upload_above, settings.unitSystem)}):</span>
                      <span className={`font-bold ${uploadData.limitsCheck.isUploadAbove ? "text-warning-fg" : "text-success-fg"}`}>
                        {currentUpload != null ? bytesToString(currentUpload, settings.unitSystem) : "—"} {uploadData.limitsCheck.isUploadAbove ? "(Met)" : "(Below)"}
                      </span>
                    </div>
                  </div>
                  <p className="text-2xs text-fg-muted leading-tight">
                    {uploadConversion.note
                      ? uploadConversion.note
                      : uploadData.limitsCheck.isRatioBlocked
                      ? `Bonus exchange is disabled when ratio exceeds ${uploadConversion.limits.ratio_above} AND total upload exceeds ${bytesToString(
                          uploadConversion.limits.upload_above,
                          settings.unitSystem
                        )}.`
                      : `Both ratio (>${uploadConversion.limits.ratio_above}) and upload (>${bytesToString(
                          uploadConversion.limits.upload_above,
                          settings.unitSystem
                        )}) thresholds must be concurrently exceeded before bonus exchange locks.`}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tokens Conversion Grid (e.g. OPS) */}
      {tokensConversion && tokensData && (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${dimClass}`}>
            {/* 1. Current Bonus Points, which also toggles its line on the history chart */}
            <div
              {...selectableProps(bonusChart, "Bonus Points")}
              className={`flex-1 min-w-[200px] bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(bonusChart)}`}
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
                {tokensConversion.note && (
                  <p className="text-2xs text-fg-muted mt-1.5 pl-0.5 leading-normal flex items-start gap-1">
                    <span className="text-fg-subtle shrink-0 mt-0.5">ℹ</span>
                    <span className="break-words">{tokensConversion.note}</span>
                  </p>
                )}
              </div>
            </div>

            {/* 2. Current Redeemable Tokens, which toggles its line on the history chart */}
            <div
              {...selectableProps(redeemableTokensChart, "Redeemable Tokens")}
              className={`flex-1 min-w-[200px] tone-redeemable-tokens bg-surface hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-1.5 ${selectableClass(redeemableTokensChart)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-lg border ${TONE_ICON} flex items-center justify-center shrink-0 shadow-2xs`}>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z" />
                    </svg>
                  </div>
                  <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate">
                    Redeemable Now
                  </span>
                </div>
                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0 ${TONE_CHIP}`}>
                  Liquid
                </span>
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
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z" />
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
                  {dailyEarning && bestTokenTier ? (
                    <span title={`~+${(dailyEarning.dailyBonus * (bestTokenTier.value / bestTokenTier.points)).toFixed(1)} tokens/day (+${Math.round(dailyEarning.dailyBonus).toLocaleString()} BP)`}>
                      ~+{(dailyEarning.dailyBonus * (bestTokenTier.value / bestTokenTier.points)).toFixed(1)} tokens/day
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
