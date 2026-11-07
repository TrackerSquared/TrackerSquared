import { useState, type ReactNode } from "react";
import type { Source, Tracker } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { getDefinitionIconUrl } from "../../api/definitions";
import { DATA_SOURCES, SOURCE_LABELS } from "../../utils/sources";
import { formatDate, formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../ui/chipStyles";
import { Card } from "../ui/Card";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { Skeleton } from "../ui/Skeleton";
import { TrackerWarningButton } from "./TrackerWarningButton";

// Full class names so Tailwind can find them. Stale and error use the warning
// colours from PROBLEM_ACCENT so they match the warning icon.
const STATUS_DOT: Record<Source["status"], { dot: string; label: string }> = {
  ok: { dot: "bg-emerald-500", label: "OK" },
  new: { dot: "bg-slate-300 dark:bg-slate-600", label: "Waiting for first data" },
  stale: { dot: "bg-yellow-400", label: "Stale" },
  error: { dot: "bg-red-600 dark:bg-red-500", label: "Failing" },
};

interface TrackerProfileHeaderProps {
  tracker: Tracker;
  // Left out while they're unknown (the page is drawn from a cached tracker
  // row that didn't carry them): the sources line is a skeleton and there's
  // no warning, since neither can be worked out without them.
  sources?: Source[];
  // Opens the edit drawer on its Sources tab.
  onManageSources?: () => void;
  // Opens the userscript drawer. Left out when the tracker has no userscript.
  onOpenUserscript?: () => void;
  // The page's buttons, top right.
  actions: ReactNode;
}

// The top of the tracker page: a banner tinted by the tracker's own icon, the
// avatar overlapping it, then who the tracker is (name, link, rank, joined)
// and where its data comes from.
export function TrackerProfileHeader({ tracker, sources, onManageSources, onOpenUserscript, actions }: TrackerProfileHeaderProps) {
  const { settings } = useSettings();
  const group = tracker.last_group_event;

  return (
    <Card as="section" className="overflow-hidden" aria-label={tracker.name}>
      <Banner slug={tracker.slug} />

      <div className="px-5 sm:px-7 pb-5 sm:pb-6 flex flex-col sm:flex-row gap-x-5 gap-y-3">
        {/* The card-coloured frame cuts the avatar out of the banner behind it. */}
        <div className="-mt-10 relative w-fit shrink-0 self-start rounded-[28px] bg-white dark:bg-slate-900 p-1 shadow-md">
          <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="profile" variant="blue" />
        </div>

        <div className="min-w-0 flex-1 sm:pt-3 space-y-2.5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              {/* Baseline alignment sits the icon on the same line as the letters, which holds
                  for any font; centring depends on where the font places glyphs in the line box. */}
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">{tracker.name}</h1>
                {sources && (
                  <TrackerWarningButton
                    tracker={tracker}
                    sources={sources}
                    onManage={onManageSources}
                    size="lg"
                    // An icon-only button's baseline is its bottom edge; shifting by its
                    // 2px padding puts the icon itself on the text baseline.
                    className="translate-y-0.5"
                  />
                )}
                {!tracker.is_active && (
                  <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS} self-center`} title="Paused: nothing syncs and no warnings are shown">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500" />
                    Inactive
                  </span>
                )}
              </div>

              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-slate-500 dark:text-slate-400">
                <a
                  href={tracker.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400 transition-colors min-w-0"
                >
                  <span className="truncate max-w-[240px] sm:max-w-md">{tracker.url}</span>
                  <span className="text-xs">↗</span>
                </a>
                {group && (
                  <>
                    <Dot />
                    <span className="font-semibold text-slate-700 dark:text-slate-200" title={`Since ${formatDate(group.timestamp)}`}>
                      {group.to_group}
                    </span>
                  </>
                )}
                {tracker.join_date && (
                  <>
                    <Dot />
                    <span title={getTimestampTooltip(tracker.join_date, settings.timeFormat)}>Joined {formatDate(tracker.join_date)}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 -ml-2 md:ml-0 md:-mr-2">{actions}</div>
          </div>

          {sources ? (
            <SourcesLine sources={sources} onOpenUserscript={onOpenUserscript} />
          ) : (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800" aria-hidden>
              <Skeleton className="h-5 w-72" />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function Dot() {
  return <span className="text-slate-300 dark:text-slate-600" aria-hidden>·</span>;
}

// The tracker's icon blown up and blurred into a wash of its colours. Blurring
// hides how small most icons are. Without an icon it's a plain gradient.
function Banner({ slug }: { slug: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showIcon = Boolean(slug) && failed !== slug;
  return (
    <div className="relative h-24 sm:h-28 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900" aria-hidden>
      {showIcon && (
        <img
          src={getDefinitionIconUrl(slug)}
          alt=""
          onError={() => setFailed(slug)}
          className="absolute inset-0 w-full h-full object-cover scale-150 blur-2xl saturate-150 opacity-70 dark:opacity-45 select-none"
        />
      )}
      {/* Fades into the card so the banner doesn't end on a hard edge. */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-white/40 dark:to-slate-900/40" />
    </div>
  );
}

function SourcesLine({ sources, onOpenUserscript }: { sources: Source[]; onOpenUserscript?: () => void }) {
  const { settings } = useSettings();
  const ordered = DATA_SOURCES.flatMap((name) => sources.filter((s) => s.source === name));
  const hasUserscriptSource = ordered.some((s) => s.source === "userscript");
  const entryClass = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs";

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-2.5 border-t border-slate-100 dark:border-slate-800">
      <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1">Sources</span>

      {ordered.length === 0 && <span className="text-xs text-slate-500 dark:text-slate-400 px-2">None enabled, so nothing is being collected</span>}

      {ordered.map((s) => {
        const status = STATUS_DOT[s.status];
        const synced = s.last_sync ? formatTimestamp(s.last_sync, settings.timeFormat) : "no data yet";
        const title = `${SOURCE_LABELS[s.source]}: ${status.label}${s.last_sync ? `, last data ${getTimestampTooltip(s.last_sync, settings.timeFormat) ?? ""}` : ""}`;
        const body = (
          <>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dot}`} />
            <span className="font-semibold text-slate-700 dark:text-slate-200">{SOURCE_LABELS[s.source]}</span>
            <span className="text-slate-400 dark:text-slate-500">{synced}</span>
          </>
        );
        return s.source === "userscript" && onOpenUserscript ? (
          <button
            key={s.source}
            type="button"
            onClick={onOpenUserscript}
            title={`${title}. Click to open the userscript.`}
            className={`${entryClass} hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer`}
          >
            {body}
            <span className="text-slate-400 dark:text-slate-500">↗</span>
          </button>
        ) : (
          <span key={s.source} title={title} className={entryClass}>
            {body}
          </span>
        );
      })}

      {/* The userscript can be installed before its source is turned on. */}
      {!hasUserscriptSource && onOpenUserscript && (
        <button
          type="button"
          onClick={onOpenUserscript}
          title="Open the browser userscript for this tracker"
          className={`${entryClass} text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-400 transition-colors cursor-pointer`}
        >
          Userscript ↗
        </button>
      )}

    </div>
  );
}
