import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { Tracker } from "../../../types/tracker";
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent, type TrackerEventState } from "../../../types/trackerEvents";
import { useUrlState } from "../../../hooks/useUrlState";
import { intParam } from "../../../utils/viewState";
import { formatDate } from "../../../utils/format";
import { trackerLabel } from "../../../utils/trackers";
import { SectionCard } from "../../ui/SectionCard";
import { StatusChip, type StatusTone } from "../../ui/StatusChip";
import { Button, IconButton } from "../../ui/Button";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { ChevronLeftIcon, ChevronRightIcon } from "../../ui/icons";
import { dayCoverage, dayKey, trackerCount, yearWeeks, type CalendarDay } from "./freeleechCalendar";

const YEAR_PARAM = intParam({ min: 1970 });

const STATE_CHIPS: Record<TrackerEventState, { tone: StatusTone; label: string }> = {
  active: { tone: "ok", label: "Running" },
  scheduled: { tone: "accent", label: "Upcoming" },
  ended: { tone: "neutral", label: "Ended" },
};

// Full class names so Tailwind can find them. By trackers with freeleech
// that day: none, 1, 2, 3 or more.
const SHADES = ["bg-muted", "bg-success/25", "bg-success/55", "bg-success"] as const;
const shade = (count: number) => SHADES[Math.min(count, SHADES.length - 1)];

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString(undefined, { month: "short" }));
// Rows are Monday to Sunday; every other one is named.
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];

const longDay = (date: Date) => date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// The card opened by clicking a day: which day, and where its square is.
interface DayCard {
  key: string;
  date: Date;
  rect: DOMRect;
}

const CARD_WIDTH = 340;

interface FreeleechCalendarProps {
  // Every event of the trackers shown, upcoming ones included.
  events: TrackerEvent[];
  trackers: Tracker[];
  now: number;
  // Opens the events drawer filtered to a tracker.
  onOpenTracker: (trackerSlug: string) => void;
}

// A year of freeleech, one square per day, shaded by how many trackers had
// freeleech at some point that day. Clicking a day opens a card beside it
// listing its events, each opening the drawer.
export function FreeleechCalendar({ events, trackers, now, onOpenTracker }: FreeleechCalendarProps) {
  const thisYear = new Date(now).getFullYear();
  const [year, setYear] = useUrlState("year", YEAR_PARAM, thisYear);
  const [card, setCard] = useState<DayCard | null>(null);

  const trackerMap = useMemo(() => new Map(trackers.map((t) => [t.slug, t])), [trackers]);
  const labelOf = (slug: string) => {
    const t = trackerMap.get(slug);
    return t ? trackerLabel(t) : slug;
  };
  const weeks = useMemo(() => yearWeeks(year), [year]);
  const coverage = useMemo(() => dayCoverage(events, year), [events, year]);
  const today = dayKey(new Date(now));

  // The card closes on a click elsewhere, Escape, scrolling or resizing.
  const isOpen = card !== null;
  useEffect(() => {
    if (!isOpen) return;
    const close = () => setCard(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-day-card], [data-day-square]")) close();
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [isOpen]);

  // Clicking the open day again closes its card.
  const toggleDay = (key: string, date: Date, el: Element) =>
    setCard((c) => (c?.key === key ? null : { key, date, rect: el.getBoundingClientRect() }));

  // A month's name over the week holding its 1st.
  const monthLabels = weeks.map((week) => {
    const first = week.find((d) => d.inYear && d.date.getDate() === 1);
    return first ? MONTHS[first.date.getMonth()] : "";
  });

  const goTo = (y: number) => {
    setYear(y);
    setCard(null);
  };

  return (
    <SectionCard
      title="Calendar"
      subtitle={`${coverage.size} ${coverage.size === 1 ? "day" : "days"} with freeleech in ${year}`}
      actions={
        <div className="flex items-center gap-1">
          {/* Always laid out, hidden on this year, so the arrows never move. */}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => goTo(thisYear)}
            className={year === thisYear ? "invisible" : ""}
            aria-hidden={year === thisYear}
            tabIndex={year === thisYear ? -1 : undefined}
          >
            This year
          </Button>
          <IconButton size="sm" variant="ghost" icon={<ChevronLeftIcon />} aria-label={`Show ${year - 1}`} onClick={() => goTo(year - 1)} />
          <span className="w-12 text-center text-sm font-bold text-fg tabular-nums">{year}</span>
          <IconButton size="sm" variant="ghost" icon={<ChevronRightIcon />} aria-label={`Show ${year + 1}`} onClick={() => goTo(year + 1)} />
        </div>
      }
    >
      <div className="overflow-x-auto">
        {/* A new year fades in, so the squares don't just snap to new shades. */}
        <motion.div
          key={year}
          initial={{ opacity: 0.35 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="grid gap-[3px] min-w-[720px]"
          style={{ gridTemplateColumns: `auto repeat(${weeks.length}, minmax(0, 1fr))` }}
        >
          <span />
          {monthLabels.map((label, i) => (
            <span key={i} className="text-3xs font-semibold text-fg-subtle whitespace-nowrap overflow-visible h-4">
              {label}
            </span>
          ))}
          {WEEKDAY_LABELS.map((weekday, row) => (
            <DayRow
              key={row}
              weekday={weekday}
              days={weeks.map((week) => week[row])}
              coverage={coverage}
              today={today}
              openKey={card?.key ?? null}
              labelOf={labelOf}
              onToggle={toggleDay}
            />
          ))}
        </motion.div>
      </div>

      <div className="flex items-center justify-end gap-1.5 text-3xs text-fg-subtle">
        <span>Trackers with freeleech:</span>
        {SHADES.map((cls, i) => (
          <span key={cls} className="inline-flex items-center gap-1">
            <span className={`w-3 h-3 rounded-[3px] ${cls}`} aria-hidden />
            {i === SHADES.length - 1 ? `${i}+` : i}
          </span>
        ))}
      </div>

      {card &&
        createPortal(
          <DayCardPanel
            card={card}
            events={coverage.get(card.key) ?? []}
            trackerMap={trackerMap}
            labelOf={labelOf}
            onOpenTracker={(slug) => {
              setCard(null);
              onOpenTracker(slug);
            }}
          />,
          document.body,
        )}
    </SectionCard>
  );
}

// One weekday across the year: its label, then a square per week. Days with
// freeleech are buttons; the rest are plain squares, so Tab only stops where
// there's something to see.
function DayRow({
  weekday,
  days,
  coverage,
  today,
  openKey,
  labelOf,
  onToggle,
}: {
  weekday: string;
  days: CalendarDay[];
  coverage: Map<string, TrackerEvent[]>;
  today: string;
  openKey: string | null;
  labelOf: (slug: string) => string;
  onToggle: (key: string, date: Date, el: Element) => void;
}) {
  return (
    <>
      <span className="pr-1.5 text-3xs font-semibold text-fg-subtle leading-none self-center">{weekday}</span>
      {days.map(({ date, inYear }) => {
        const key = dayKey(date);
        if (!inYear) return <span key={key} />;
        const dayEvents = coverage.get(key) ?? [];
        const count = trackerCount(dayEvents);
        const ring = key === openKey ? "ring-2 ring-accent" : key === today ? "ring-2 ring-danger" : "";
        const base = `aspect-square rounded-[3px] ${shade(count)} ${ring}`;
        if (count === 0) {
          return <span key={key} className={base} title={formatDate(date)} />;
        }
        const names = [...new Set(dayEvents.map((e) => labelOf(e.tracker_slug)))].join(", ");
        return (
          <button
            key={key}
            type="button"
            data-day-square
            onClick={(e) => onToggle(key, date, e.currentTarget)}
            aria-expanded={key === openKey}
            aria-label={`${formatDate(date)}: freeleech on ${names}`}
            title={`${formatDate(date)}: ${names}`}
            className={`${base} cursor-pointer hover:ring-2 hover:ring-accent-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
          />
        );
      })}
    </>
  );
}

// The card beside a day: the date, then each event that ran on it. Opens
// below the day, or above it near the bottom of the window.
function DayCardPanel({
  card,
  events,
  trackerMap,
  labelOf,
  onOpenTracker,
}: {
  card: DayCard;
  events: TrackerEvent[];
  trackerMap: Map<string, Tracker>;
  labelOf: (slug: string) => string;
  onOpenTracker: (trackerSlug: string) => void;
}) {
  const { rect } = card;
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - CARD_WIDTH / 2, window.innerWidth - CARD_WIDTH - 8));
  const below = rect.bottom + 260 < window.innerHeight;
  return (
    <div
      data-day-card
      role="dialog"
      aria-label={longDay(card.date)}
      className="fixed z-50 rounded-xl border border-line bg-raised shadow-lg p-3 space-y-2"
      style={{
        width: CARD_WIDTH,
        left,
        top: below ? rect.bottom + 6 : rect.top - 6,
        transform: below ? undefined : "translateY(-100%)",
      }}
    >
      <h3 className="text-xs font-bold text-fg">{longDay(card.date)}</h3>
      <ul className="space-y-0.5">
        {events.map((e) => {
          const tracker = trackerMap.get(e.tracker_slug);
          const chip = STATE_CHIPS[e.state];
          const body = (
            <>
              <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-fg truncate">{labelOf(e.tracker_slug)}</span>
                  <span className="text-fg-secondary truncate">{TRACKER_EVENT_KIND_LABELS[e.kind]}</span>
                </div>
                <div className="text-2xs text-fg-muted tabular-nums truncate">
                  {formatDate(e.starts_at, true)} → {formatDate(e.ends_at, true)}
                </div>
              </div>
              <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
            </>
          );
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onOpenTracker(e.tracker_slug)}
                title={`Show ${tracker?.name ?? e.tracker_slug}'s freeleech events`}
                className="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-muted transition-colors cursor-pointer"
              >
                {body}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
