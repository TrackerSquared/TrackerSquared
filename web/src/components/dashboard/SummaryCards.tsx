import { useMemo, type ReactNode } from "react";
import type { TrackerWithStats } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatDeltaBytes, formatDeltaNumber, formatBuffer } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { calculateReserveBuffer, calculateEffectiveBuffer } from "../../utils/bonusConversion";
import { rangeLabel } from "../../utils/ranges";
import type { WidgetProps } from "./types";

type Delta = ReturnType<typeof formatDeltaBytes>;
type Tone = "emerald" | "indigo" | "sky" | "amber" | "rose";

// Full class names per tone, so Tailwind can find them.
const TONES: Record<Tone, { icon: string; chip: string; value: string }> = {
  emerald: {
    icon: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30",
    value: "text-slate-900 dark:text-slate-100",
  },
  indigo: {
    icon: "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400",
    chip: "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30",
    value: "text-slate-900 dark:text-slate-100",
  },
  sky: {
    icon: "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400",
    chip: "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 ring-1 ring-sky-600/20 dark:ring-sky-500/30",
    value: "text-slate-900 dark:text-slate-100",
  },
  amber: {
    icon: "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400",
    chip: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-600/20 dark:ring-amber-500/30",
    value: "text-amber-600 dark:text-amber-400",
  },
  rose: {
    icon: "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400",
    chip: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30",
    value: "text-rose-600 dark:text-rose-400",
  },
};

const NEUTRAL_CHIP = "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400";

const ICON_PATHS = {
  upload: "M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18",
  download: "M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3",
  buffer:
    "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
  bonus:
    "M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z",
};

interface CardSpec {
  key: string;
  label: string;
  icon: string;
  tone: Tone;
  value: string;
  delta: Delta;
  // Whether a fall is bad news (red) or just a change (grey).
  fallIsBad: boolean;
  // The value itself is bad news, e.g. a negative buffer: shown in red.
  alarm?: boolean;
  aside?: ReactNode;
}

interface FleetTotals {
  upload: number;
  download: number;
  buffer: number;
  bonusPoints: number;
  bonusBuffer: number;
  effectiveBuffer: number;
  uploadDelta: number;
  downloadDelta: number;
  bufferDelta: number;
  bonusPointsDelta: number;
  bonusBufferDelta: number;
  effectiveBufferDelta: number;
}

// Sums current values and their change over the range across all trackers.
function sumFleet(trackersWithStats: TrackerWithStats[]): FleetTotals {
  const t: FleetTotals = {
    upload: 0, download: 0, buffer: 0, bonusPoints: 0, bonusBuffer: 0, effectiveBuffer: 0,
    uploadDelta: 0, downloadDelta: 0, bufferDelta: 0, bonusPointsDelta: 0, bonusBufferDelta: 0, effectiveBufferDelta: 0,
  };

  for (const { tracker, stats } of trackersWithStats) {
    if (!stats) continue;
    const curUp = stats.current.upload ?? 0;
    const curDown = stats.current.download ?? 0;
    const curBP = stats.current.bonus_points ?? 0;
    const prevUp = stats.previous.upload ?? curUp;
    const prevDown = stats.previous.download ?? curDown;
    const prevBP = stats.previous.bonus_points ?? curBP;

    t.upload += curUp;
    t.download += curDown;
    t.bonusPoints += curBP;
    t.uploadDelta += stats.delta.upload ?? 0;
    t.downloadDelta += stats.delta.download ?? 0;
    t.bonusPointsDelta += stats.delta.bonus_points ?? 0;

    const uploadTarget = tracker.definition?.bonus_conversion?.upload;
    const curBonusBuf = calculateReserveBuffer(curBP, uploadTarget);
    t.bonusBuffer += curBonusBuf;
    t.bonusBufferDelta += curBonusBuf - calculateReserveBuffer(prevBP, uploadTarget);

    const curRealBuf = curUp - curDown;
    const prevRealBuf = prevUp - prevDown;
    const curEff = calculateEffectiveBuffer(curRealBuf, curBP, uploadTarget, { upload: curUp, download: curDown }) ?? curRealBuf;
    const prevEff = calculateEffectiveBuffer(prevRealBuf, prevBP, uploadTarget, { upload: prevUp, download: prevDown }) ?? prevRealBuf;
    t.effectiveBuffer += curEff;
    t.effectiveBufferDelta += curEff - prevEff;
  }

  t.buffer = t.upload - t.download;
  t.bufferDelta = t.uploadDelta - t.downloadDelta;
  return t;
}

function compactPoints(points: number): string {
  if (points >= 1_000_000) return `${(points / 1_000_000).toFixed(1)}M pts`;
  if (points >= 1000) return `${Math.round(points / 1000)}k pts`;
  return `${points} pts`;
}

function buildCards(t: FleetTotals, combine: boolean, unitSystem: UnitSystemOption): CardSpec[] {
  const buffer = combine ? t.effectiveBuffer : t.buffer;
  return [
    {
      key: "upload",
      label: "Upload",
      icon: ICON_PATHS.upload,
      tone: "emerald",
      value: bytesToString(t.upload, unitSystem),
      delta: formatDeltaBytes(t.uploadDelta, unitSystem),
      fallIsBad: true,
    },
    {
      key: "download",
      label: "Download",
      icon: ICON_PATHS.download,
      tone: "indigo",
      value: bytesToString(t.download, unitSystem),
      delta: formatDeltaBytes(t.downloadDelta, unitSystem),
      fallIsBad: false,
    },
    {
      key: "buffer",
      label: "Buffer",
      icon: ICON_PATHS.buffer,
      tone: "sky",
      alarm: buffer < 0,
      value: formatBuffer(buffer, unitSystem),
      delta: formatDeltaBytes(combine ? t.effectiveBufferDelta : t.bufferDelta, unitSystem),
      fallIsBad: true,
    },
    combine
      ? {
          key: "bonus",
          label: "Bonus buffer",
          icon: ICON_PATHS.bonus,
          tone: "amber",
          value: bytesToString(t.bonusBuffer, unitSystem),
          delta: formatDeltaBytes(t.bonusBufferDelta, unitSystem),
          fallIsBad: true,
          aside: (
            <span title={`${t.bonusPoints.toLocaleString()} raw bonus points`}>{compactPoints(t.bonusPoints)}</span>
          ),
        }
      : {
          key: "bonus",
          label: "Bonus points",
          icon: ICON_PATHS.bonus,
          tone: "amber",
          value: t.bonusPoints.toLocaleString(),
          delta: formatDeltaNumber(t.bonusPointsDelta),
          fallIsBad: true,
        },
  ];
}

function SummaryCard({ card, label }: { card: CardSpec; label: string }) {
  const tone = TONES[card.tone];
  const face = card.alarm ? TONES.rose : tone;
  const chip = card.delta.isPositive
    ? tone.chip
    : card.delta.isNegative && card.fallIsBad
    ? TONES.rose.chip
    : NEUTRAL_CHIP;

  return (
    <div className="@container min-w-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate">
          {card.label}
        </span>
        <span className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center ${face.icon}`}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d={card.icon} />
          </svg>
        </span>
      </div>
      <div className="min-w-0">
        <div className={`text-xl @[15rem]:text-2xl font-black tracking-tight truncate ${face.value}`}>{card.value}</div>
        <div className="mt-2 flex items-center justify-between gap-1.5 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold whitespace-nowrap ${chip}`}>
              {card.delta.isPositive && "↑"}
              {card.delta.isNegative && "↓"}
              {card.delta.text}
            </span>
            <span className="text-slate-400 dark:text-slate-500">({label})</span>
          </div>
          {card.aside && <span className="hidden @[14rem]:inline text-[11px] text-slate-400 dark:text-slate-500 truncate">{card.aside}</span>}
        </div>
      </div>
    </div>
  );
}

// Fleet totals for upload, download, buffer and bonus, with their change over
// the range. Four across when the tile is wide, two by two when it isn't.
export function SummaryCards({ trackersWithStats, range }: WidgetProps) {
  const { settings } = useSettings();
  const cards = useMemo(
    () => buildCards(sumFleet(trackersWithStats), settings.combineBonusAndBuffer, settings.unitSystem),
    [trackersWithStats, settings.combineBonusAndBuffer, settings.unitSystem]
  );
  const label = rangeLabel(range);

  return (
    <div className="@container h-full">
      <div className="grid h-full grid-cols-2 @2xl:grid-cols-4 gap-4">
        {cards.map((card) => (
          <SummaryCard key={card.key} card={card} label={label} />
        ))}
      </div>
    </div>
  );
}
