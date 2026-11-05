import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { Source, Tracker, TrackerStats } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { formatDeltaBytes, formatRatio, formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { newestSync, trackerHealth, type TrackerHealth } from "../../utils/sources";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { rangeLabel } from "../../utils/ranges";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { DashboardTile } from "./DashboardTile";
import { SliderArrow, SliderTrack } from "./Slider";
import { useSlider } from "./useSlider";
import { metricChange } from "./movers";
import { cardDetail, columnCapacity, railGrid, railIsDistinct, railShape, sliderColumns, STRIP_CARD_PX, stripLayout, type CardDetail } from "./railLayout";
import { useContainerWidth } from "react-grid-layout";
import { orderTrackers, parseRailOptions } from "./railOptions";
import { PriorityList } from "./PriorityList";
import type { WidgetOptionsEditorProps, WidgetProps } from "./types";

// Full class names so Tailwind can find them.
const HEALTH_DOT: Record<TrackerHealth, string> = {
  ok: "bg-emerald-500",
  new: "bg-sky-500",
  none: "bg-slate-400",
  stale: PROBLEM_ACCENT.stale.fill,
  error: PROBLEM_ACCENT.error.fill,
};

const HEALTH_TEXT: Record<TrackerHealth, string> = {
  ok: "Healthy",
  new: "Waiting for first sync",
  none: "No sources enabled",
  stale: "Stale",
  error: "Failing",
};

const healthText = (health: TrackerHealth | null) => (health ? HEALTH_TEXT[health] : "Paused");

interface Entry {
  tracker: Tracker;
  stats: TrackerStats | null;
  sources: Source[];
  label: string;
  health: TrackerHealth | null;
}

function AvatarWithDot({ tracker, health }: { tracker: Tracker; health: TrackerHealth | null }) {
  return (
    <span className="relative shrink-0">
      <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="xs" />
      {health && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-slate-50 dark:ring-slate-800 ${HEALTH_DOT[health]}`}
          aria-hidden
        />
      )}
    </span>
  );
}

const CHIP_CLASS =
  "rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-white dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

// A tracker as a card of its own, styled like the other dashboard tiles.
const DISTINCT_CLASS =
  "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:border-blue-300 dark:hover:border-blue-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

const dimIfPaused = (health: TrackerHealth | null) => (health === null ? "opacity-50" : "");

function toEntries(trackersWithStats: WidgetProps["trackersWithStats"], options: WidgetProps["options"]): Entry[] {
  const entries = trackersWithStats
    .map(({ tracker, stats, sources }) => ({
      tracker,
      stats,
      sources,
      label: trackerLabel(tracker),
      health: trackerHealth(tracker.is_active, sources),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return orderTrackers(entries, parseRailOptions(options).order);
}

// A tracker as just its icon in a small square card of its own, styled like
// the other dashboard tiles. `className` sets its height.
function IconCard({ entry: { tracker, label, health }, className }: { entry: Entry; className: string }) {
  return (
    <Link
      to={trackerPath(tracker)}
      title={`${tracker.name}: ${healthText(health)}`}
      aria-label={label}
      className={`relative aspect-square shrink-0 p-[5px] ${DISTINCT_CLASS} ${dimIfPaused(health)} ${className}`}
    >
      <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="xs" className="w-full! h-full!" />
      {health && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${HEALTH_DOT[health]}`}
          aria-hidden
        />
      )}
    </Link>
  );
}

// Every tracker as a quick link to its page, with a dot for its health;
// paused trackers are dimmed. Trackers come in the order chosen in Customise
// (alphabetical by default). It never scrolls down. Each extra row of height
// shows one more row of trackers, and the rows stretch to fill the tile (see
// railLayout.ts for the sizing rules).
//
// Its shape follows the tile's:
// - short, or one column wide: a row or column of small icon cards with no
//   tile around them; a row that doesn't fit slides along;
// - tall and narrow: a column of the first trackers that fit, with names,
//   then how old each tracker's data is;
// - otherwise: a grid of cards that show more as they get taller
//   (cardDetail). If they don't all fit, arrows slide it along one column of
//   cards at a time, round and round.
export function TrackerRail({ trackersWithStats, range, size, options }: WidgetProps) {
  const { settings } = useSettings();
  const entries = useMemo(() => toEntries(trackersWithStats, options), [trackersWithStats, options]);
  const slider = useSlider();
  const shape = railShape(size);
  const { width, containerRef, mounted } = useContainerWidth();

  // Short strips and one-wide columns are the same small icon cards with no
  // tile around them, in a row or a column. A row that doesn't fit becomes an
  // endless carousel with an arrow either side, that can also be dragged or
  // scrolled sideways.
  if (shape === "strip") {
    const strip = stripLayout(width, STRIP_CARD_PX, entries.length);
    return (
      <nav ref={containerRef} aria-label="Trackers" className="h-full flex items-center gap-2">
        {!mounted ? null : strip.slides ? (
          <>
            <SliderArrow slider={slider} direction="previous" label="Previous trackers" inline />
            <SliderTrack
              slider={slider}
              visible={strip.visible}
              className="flex-1 py-px"
              columns={sliderColumns(entries, slider.offset, 1, strip.visible).map(([entry], i) => (
                <div className="flex justify-center">
                  <IconCard key={`${entry.tracker.id}:${i}`} entry={entry} className="h-11" />
                </div>
              ))}
            />
            <SliderArrow slider={slider} direction="next" label="Next trackers" inline />
          </>
        ) : (
          // gap-1 is railLayout's DISTINCT_GAP_PX, and h-11 its STRIP_CARD_PX.
          <div className="flex gap-1 py-px">
            {entries.map((entry) => (
              <IconCard key={entry.tracker.id} entry={entry} className="h-11" />
            ))}
          </div>
        )}
      </nav>
    );
  }

  if (shape === "column" && railIsDistinct(size)) {
    const slots = columnCapacity(size.h);
    return (
      <nav aria-label="Trackers" className="h-full">
        {/* gap-1 is railLayout's DISTINCT_GAP_PX. */}
        <ul className="grid h-full gap-1 p-px" style={{ gridTemplateRows: `repeat(${slots}, minmax(0, 1fr))` }}>
          {entries.slice(0, slots).map((entry) => (
            <li key={entry.tracker.id} className="min-h-0 flex justify-center">
              <IconCard entry={entry} className="h-full" />
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  if (shape === "column") {
    const slots = columnCapacity(size.h);
    return (
      <nav
        aria-label="Trackers"
        className="h-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
      >
        {/* p-2 and gap-1.5 are railLayout's COLUMN_PADDING_PX and COLUMN_GAP_PX. */}
        <ul className="grid h-full gap-1.5 p-2" style={{ gridTemplateRows: `repeat(${slots}, minmax(0, 1fr))` }}>
          {entries.slice(0, slots).map(({ tracker, sources, label, health }) => {
            const lastData = newestSync(sources);
            return (
              <li key={tracker.id} className="min-h-0">
                <Link
                  to={trackerPath(tracker)}
                  title={`${tracker.name}: ${healthText(health)}`}
                  className={`flex items-center h-full gap-2 px-1.5 ${CHIP_CLASS} ${dimIfPaused(health)}`}
                >
                  <AvatarWithDot tracker={tracker} health={health} />
                  <span className="min-w-0 flex-1 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{label}</span>
                  {size.w >= 3 && lastData && (
                    <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500" title={getTimestampTooltip(lastData, settings.timeFormat)}>
                      {formatTimestamp(lastData, settings.timeFormat)}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  const grid = railGrid(size, entries.length);
  const detail = cardDetail(grid.cardPx);
  const slides = entries.length > grid.perPage;
  // Buffer as the summary shows it: with converted bonus when that's on.
  const bufferMetric = settings.combineBonusAndBuffer ? "effectiveBuffer" : "buffer";
  const card = (entry: Entry) => <TrackerCard entry={entry} detail={detail} range={range} bufferMetric={bufferMetric} />;

  return (
    <DashboardTile
      title="Trackers"
      badge={<span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{entries.length}</span>}
      link={{ to: "/trackers", label: "Manage" }}
      flush
    >
      {/* py-3 is part of railLayout's GRID_CHROME_PX. */}
      {slides ? (
        <div className="relative h-full py-3 px-9">
          <SliderTrack
            slider={slider}
            visible={grid.cols}
            className="h-full"
            columns={sliderColumns(entries, slider.offset, grid.rows, grid.cols).map((column) => (
              // Columns are 8px apart: 4px each side.
              <ul className="grid h-full gap-2 px-1" style={{ gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }}>
                {column.map((entry, i) => (
                  <li key={`${entry.tracker.id}:${i}`} className="min-h-0">
                    {card(entry)}
                  </li>
                ))}
              </ul>
            ))}
          />
          <SliderArrow slider={slider} direction="previous" label="Previous trackers" />
          <SliderArrow slider={slider} direction="next" label="Next trackers" />
        </div>
      ) : (
        <ul
          className="grid h-full gap-2 px-4 py-3"
          style={{
            gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
          }}
        >
          {entries.map((entry) => (
            <li key={entry.tracker.id} className="min-h-0">
              {card(entry)}
            </li>
          ))}
        </ul>
      )}
    </DashboardTile>
  );
}

// Choose the order trackers appear in: the column shows the first that fit,
// and the strip and grid start with them.
export function RailOptionsEditor({ options, onChange, trackersWithStats }: WidgetOptionsEditorProps) {
  const entries = toEntries(trackersWithStats, options);
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Drag trackers into the order you want them. When the tile can't show them all, the ones at the top come first.
      </p>
      <PriorityList
        items={entries.map(({ tracker, label, health }) => ({
          key: tracker.id,
          label: (
            <span className="flex items-center gap-2.5">
              <AvatarWithDot tracker={tracker} health={health} />
              <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{label}</span>
              <span className="text-xs text-slate-400 dark:text-slate-500 truncate">{tracker.name}</span>
            </span>
          ),
        }))}
        onReorder={(order) => onChange({ ...options, order })}
      />
    </div>
  );
}

function TrackerCard({
  entry: { tracker, stats, sources, label, health },
  detail,
  range,
  bufferMetric,
}: {
  entry: Entry;
  detail: CardDetail;
  range: WidgetProps["range"];
  bufferMetric: "buffer" | "effectiveBuffer";
}) {
  const { settings } = useSettings();
  const lastData = newestSync(sources);
  const age = lastData ? formatTimestamp(lastData, settings.timeFormat) : null;
  const ageTitle = lastData ? getTimestampTooltip(lastData, settings.timeFormat) : undefined;
  const healthClass = health === "stale" || health === "error" ? PROBLEM_ACCENT[health].text : "text-slate-500 dark:text-slate-400";
  const bufferChange = detail === "stats" ? metricChange(tracker, stats, bufferMetric) : null;

  return (
    <Link
      to={trackerPath(tracker)}
      title={`${tracker.name}: ${healthText(health)}`}
      className={`flex items-center gap-2.5 h-full overflow-hidden ${detail === "compact" ? "px-2 py-1" : "p-2.5"} ${CHIP_CLASS} ${dimIfPaused(health)}`}
    >
      <AvatarWithDot tracker={tracker} health={health} />
      <div className="min-w-0 flex-1 text-[11px] leading-4">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{label}</div>
        {detail === "status" && (
          <div className="truncate">
            <span className={healthClass}>{healthText(health)}</span>
            {age && (
              <span className="text-slate-400 dark:text-slate-500" title={ageTitle}>
                {" "}· {age}
              </span>
            )}
          </div>
        )}
        {(detail === "full" || detail === "stats") && (
          <>
            <div className={`truncate ${healthClass}`}>{healthText(health)}</div>
            <div className="text-slate-400 dark:text-slate-500 truncate" title={ageTitle}>
              {age ? `Data ${age}` : "No data yet"}
            </div>
          </>
        )}
        {detail === "stats" && stats && (
          <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
            <span className="text-slate-500 dark:text-slate-400" title="Ratio">
              {formatRatio(stats.current.upload, stats.current.download).text}
            </span>
            {bufferChange != null && (
              <span
                className={`font-semibold ${bufferChange >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
                title={`Buffer change, ${rangeLabel(range)}`}
              >
                {formatDeltaBytes(bufferChange, settings.unitSystem).text}
              </span>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}
