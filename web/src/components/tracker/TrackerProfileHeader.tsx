import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { useJoinSourceName } from "../../hooks/useJoinSourceName";
import { JOIN_METHODS, joinPhrase, takesSource } from "../../utils/join";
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
import { ExternalLinkIcon } from "../ui/icons";
import { FreeleechIcon } from "./ProgressionIcons";
import { hasFreeleechPerk, trackerPath } from "../../utils/trackers";

// Full class names so Tailwind can find them. Stale and error use the warning
// colours from PROBLEM_ACCENT so they match the warning icon.
const STATUS_DOT: Record<Source["status"], { dot: string; label: string }> = {
  ok: { dot: "bg-success", label: "OK" },
  new: { dot: "bg-track", label: "Waiting for first data" },
  stale: { dot: "bg-stale", label: "Stale" },
  error: { dot: "bg-danger", label: "Failing" },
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
  // Freeleech is on now: rings the avatar and badges it with the star.
  freeleechActive?: boolean;
  // A line under the sources about running and upcoming freeleech.
  freeleechLine?: ReactNode;
}

// The top of the tracker page: a banner tinted by the tracker's own icon, the
// avatar overlapping it, then who the tracker is (name, link, rank, joined)
// and where its data comes from.
export function TrackerProfileHeader({ tracker, sources, onManageSources, onOpenUserscript, actions, freeleechActive = false, freeleechLine }: TrackerProfileHeaderProps) {
  const { settings } = useSettings();
  const group = tracker.last_group_event;

  return (
    <Card as="section" className="overflow-hidden" aria-label={tracker.name}>
      <Banner slug={tracker.slug} />

      <div className="px-5 sm:px-7 pb-5 sm:pb-6 flex flex-col sm:flex-row gap-x-5 gap-y-3">
        {/* The card-coloured frame cuts the avatar out of the banner behind it. */}
        <div className="-mt-10 relative w-fit shrink-0 self-start rounded-[28px] bg-surface p-1 shadow-md">
          <div className={`rounded-3xl ${freeleechActive ? "ring-3 ring-success" : ""}`}>
            <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="profile" variant="blue" />
          </div>
          {freeleechActive && (
            <span
              role="img"
              aria-label="Freeleech is on"
              title="Freeleech is on"
              className="absolute -right-1.5 -bottom-1.5 w-8 h-8 rounded-full bg-success text-on-solid ring-4 ring-surface flex items-center justify-center"
            >
              <FreeleechIcon className="w-[18px] h-[18px]" strokeWidth={2} fill="currentColor" aria-hidden />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 sm:pt-3 space-y-2.5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              {/* Baseline alignment sits the icon on the same line as the letters, which holds
                  for any font; centring depends on where the font places glyphs in the line box. */}
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="text-3xl font-bold text-fg tracking-tight truncate">{tracker.name}</h1>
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
                    <span className="w-1.5 h-1.5 rounded-full bg-fg-subtle" />
                    Inactive
                  </span>
                )}
              </div>

              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-fg-muted">
                <a
                  href={tracker.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-accent-fg transition-colors min-w-0"
                >
                  <span className="truncate max-w-[240px] sm:max-w-md">{tracker.url}</span>
                  <ExternalLinkIcon className="w-3 h-3 shrink-0" />
                </a>
                {group && (
                  <>
                    <Dot />
                    <span className="font-semibold text-fg-secondary" title={`Since ${formatDate(group.timestamp)}`}>
                      {group.to_group}
                    </span>
                    {/* The perk comes with the group, so it sits beside it. */}
                    {hasFreeleechPerk(tracker) && (
                      <span
                        role="img"
                        aria-label={`Freeleech perk from ${group.to_group}`}
                        title={`Freeleech perk from ${group.to_group}`}
                        className="inline-flex text-fg-subtle -ml-0.5"
                      >
                        <FreeleechIcon className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />
                      </span>
                    )}
                  </>
                )}
                {(tracker.join_date || tracker.join?.method) && (
                  <>
                    <Dot />
                    <span>
                      Joined
                      {tracker.join_date && (
                        <span title={getTimestampTooltip(tracker.join_date, settings.timeFormat)}> {formatDate(tracker.join_date)}</span>
                      )}
                      <JoinedVia tracker={tracker} />
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 -ml-2 md:ml-0 md:-mr-2">{actions}</div>
          </div>

          {sources ? (
            <SourcesLine sources={sources} onOpenUserscript={onOpenUserscript} />
          ) : (
            <div className="pt-2.5 border-t border-line-subtle" aria-hidden>
              <Skeleton className="h-5 w-72" />
            </div>
          )}
          {freeleechLine}
        </div>
      </div>
    </Card>
  );
}

// "via RED invite" after the join date. The source links to it when it's one
// of your trackers; a note shows on hover.
function JoinedVia({ tracker }: { tracker: Tracker }) {
  const { data: trackers } = useQuery(queries.trackers.list());
  const nameOf = useJoinSourceName();
  const join = tracker.join;
  const phrase = joinPhrase(join, nameOf);
  if (!join?.method || !phrase) return null;
  const title = join.method === "other" ? undefined : (join.note ?? undefined);
  const from = join.from && takesSource(join.method) ? join.from : null;
  if (!from || !trackers?.some((t) => t.slug === from)) {
    return <span title={title}> {phrase}</span>;
  }
  const method = JOIN_METHODS.find((m) => m.value === join.method)?.phrase;
  return (
    <span title={title}>
      {" via "}
      <Link to={trackerPath({ slug: from })} className="font-semibold text-fg-secondary hover:text-accent-fg transition-colors">
        {nameOf(from)}
      </Link>{" "}
      {method}
    </span>
  );
}

function Dot() {
  return <span className="text-fg-faint" aria-hidden>·</span>;
}

// The tracker's icon blown up and blurred into a wash of its colours. Blurring
// hides how small most icons are. Without an icon it's a plain gradient.
function Banner({ slug }: { slug: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showIcon = Boolean(slug) && failed !== slug;
  return (
    <div className="relative h-24 sm:h-28 overflow-hidden bg-gradient-to-br from-muted to-track" aria-hidden>
      {showIcon && (
        <img
          src={getDefinitionIconUrl(slug)}
          alt=""
          onError={() => setFailed(slug)}
          className="absolute inset-0 w-full h-full object-cover scale-150 blur-2xl saturate-150 opacity-60 select-none"
        />
      )}
      {/* Fades into the card so the banner doesn't end on a hard edge. */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-surface/40" />
    </div>
  );
}

function SourcesLine({ sources, onOpenUserscript }: { sources: Source[]; onOpenUserscript?: () => void }) {
  const { settings } = useSettings();
  const ordered = DATA_SOURCES.flatMap((name) => sources.filter((s) => s.source === name));
  const hasUserscriptSource = ordered.some((s) => s.source === "userscript");
  const entryClass = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs";

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-2.5 border-t border-line-subtle">
      <span className="text-2xs font-bold text-fg-subtle uppercase tracking-wider mr-1">Sources</span>

      {ordered.length === 0 && <span className="text-xs text-fg-muted px-2">None enabled, so nothing is being collected</span>}

      {ordered.map((s) => {
        const status = STATUS_DOT[s.status];
        const synced = s.last_sync ? formatTimestamp(s.last_sync, settings.timeFormat) : "no data yet";
        const title = `${SOURCE_LABELS[s.source]}: ${status.label}${s.last_sync ? `, last data ${getTimestampTooltip(s.last_sync, settings.timeFormat) ?? ""}` : ""}`;
        const body = (
          <>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dot}`} />
            <span className="font-semibold text-fg-secondary">{SOURCE_LABELS[s.source]}</span>
            <span className="text-fg-subtle">{synced}</span>
          </>
        );
        return s.source === "userscript" && onOpenUserscript ? (
          <button
            key={s.source}
            type="button"
            onClick={onOpenUserscript}
            title={`${title}. Click to open the userscript.`}
            className={`${entryClass} hover:bg-muted transition-colors cursor-pointer`}
          >
            {body}
            <span className="text-fg-subtle">↗</span>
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
          className={`${entryClass} text-fg-muted border border-dashed border-line-emphasis hover:text-fg hover:border-fg-subtle transition-colors cursor-pointer`}
        >
          Userscript ↗
        </button>
      )}

    </div>
  );
}
