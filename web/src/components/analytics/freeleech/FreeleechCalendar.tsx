import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { Tracker } from "../../../types/tracker";
import {
  TRACKER_EVENT_KIND_LABELS,
  TRACKER_EVENT_KIND_SHORT,
  type TrackerEvent,
  type TrackerEventState,
} from "../../../types/trackerEvents";
import { useUrlState } from "../../../hooks/useUrlState";
import { intParam, oneOfParam, type ParamCodec } from "../../../utils/viewState";
import { formatDate } from "../../../utils/format";
import { eventEnd } from "../../../ui/tracker-events/trackerEventsUi";
import { trackerLabel } from "../../../utils/trackers";
import { toneStyle, trackerColors } from "../../../utils/theme";
import { SectionCard } from "../../ui/SectionCard";
import { StatusChip, type StatusTone } from "../../ui/StatusChip";
import { Button, IconButton } from "../../ui/Button";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { ChevronLeftIcon, ChevronRightIcon } from "../../ui/icons";
import { RangePills, type RangePillOption } from "../../common/RangePills";
import {
  dayCoverage,
  dayKey,
  eventsOnDay,
  monthWeeks,
  trackerCount,
  weekSegments,
  yearWeeks,
  type CalendarDay,
  type MonthDay,
} from "./freeleechCalendar";

type CalendarView = "year" | "month";

const VIEWS: readonly RangePillOption<CalendarView>[] = [
  { value: "year", label: "Year", title: "Every day of the year, shaded by how many trackers had freeleech" },
  { value: "month", label: "Month", title: "One month, with each event drawn across its days" },
];

const VIEW_PARAM = oneOfParam<CalendarView>(["year", "month"]);
const YEAR_PARAM = intParam({ min: 1970 });
// A month as "YYYY-MM".
const MONTH_PARAM: ParamCodec<string> = {
  parse: (raw) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : undefined),
  format: (value) => value,
};
const monthParamOf = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, "0")}`;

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
const WEEKDAY_NAMES = Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 5 + i).toLocaleDateString(undefined, { weekday: "short" }));

const longDay = (date: Date) => date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthName = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });

// The card opened by clicking a day: which day, where it was clicked, and
// what was clicked, to give focus back to when the card closes.
interface DayCard {
  key: string;
  date: Date;
  rect: DOMRect;
  trigger: HTMLElement;
}

const CARD_WIDTH = 340;

// The month view's rows: a day number, then up to this many bars, each this
// tall, then room for "+N more".
const LANES = 3;
const LANE_PX = 22;
const DAY_TOP_PX = 30;
const WEEK_PX = DAY_TOP_PX + LANES * LANE_PX + 24;

interface FreeleechCalendarProps {
  // Every event of the trackers shown, upcoming ones included.
  events: TrackerEvent[];
  trackers: Tracker[];
  now: number;
  // Opens the events drawer filtered to a tracker.
  onOpenTracker: (trackerSlug: string) => void;
}

// Freeleech by date, as a year of day squares shaded by how many trackers had
// freeleech, or a month with each event drawn across its days. Clicking a
// day opens a card beside it listing its events, each opening the drawer.
export function FreeleechCalendar({ events, trackers, now, onOpenTracker }: FreeleechCalendarProps) {
  const today = new Date(now);
  const thisYear = today.getFullYear();
  const thisMonth = monthParamOf(thisYear, today.getMonth());
  const [view, setView] = useUrlState("view", VIEW_PARAM, "year");
  const [year, setYear] = useUrlState("year", YEAR_PARAM, thisYear);
  const [monthParam, setMonthParam] = useUrlState("month", MONTH_PARAM, thisMonth);
  const [card, setCard] = useState<DayCard | null>(null);
  const [monthYear, monthNumber] = monthParam.split("-").map(Number);
  const month = monthNumber - 1;

  const trackerMap = useMemo(() => new Map(trackers.map((t) => [t.slug, t])), [trackers]);
  const colors = useMemo(() => trackerColors(trackers), [trackers]);
  const labelOf = (slug: string) => {
    const t = trackerMap.get(slug);
    return t ? trackerLabel(t) : slug;
  };
  const coverage = useMemo(() => dayCoverage(events, year), [events, year]);
  const monthEventCount = useMemo(() => {
    const start = new Date(monthYear, month, 1);
    const end = new Date(monthYear, month + 1, 1);
    return events.filter((e) => e.starts_at < end && e.ends_at > start).length;
  }, [events, monthYear, month]);

  // The card closes on a click elsewhere, Escape, scrolling or resizing.
  useEffect(() => {
    if (!card) return;
    const close = () => setCard(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-day-card], [data-day-trigger]")) close();
    };
    // Escape hands focus back to the day, for keyboard use.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      card.trigger.focus();
      close();
    };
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
  }, [card]);

  // Clicking the open day again closes its card.
  const toggleDay = (date: Date, el: HTMLElement) => {
    const key = dayKey(date);
    setCard((c) => (c?.key === key ? null : { key, date, rect: el.getBoundingClientRect(), trigger: el }));
  };

  const goToYear = (y: number) => {
    setYear(y);
    setCard(null);
  };
  const goToMonth = (y: number, m: number) => {
    const d = new Date(y, m, 1);
    setMonthParam(monthParamOf(d.getFullYear(), d.getMonth()));
    setCard(null);
  };

  const nav =
    view === "year" ? (
      <Navigator
        label={String(year)}
        labelClass="w-12"
        backLabel={`Show ${year - 1}`}
        nextLabel={`Show ${year + 1}`}
        onBack={() => goToYear(year - 1)}
        onNext={() => goToYear(year + 1)}
        resetLabel="This year"
        showReset={year !== thisYear}
        onReset={() => goToYear(thisYear)}
      />
    ) : (
      <Navigator
        label={monthName(monthYear, month)}
        labelClass="w-36"
        backLabel="Show the month before"
        nextLabel="Show the month after"
        onBack={() => goToMonth(monthYear, month - 1)}
        onNext={() => goToMonth(monthYear, month + 1)}
        resetLabel="This month"
        showReset={monthParam !== thisMonth}
        onReset={() => goToMonth(thisYear, today.getMonth())}
      />
    );

  return (
    <SectionCard
      title="Calendar"
      subtitle={
        view === "year"
          ? `${coverage.size} ${coverage.size === 1 ? "day" : "days"} with freeleech in ${year}`
          : `${monthEventCount} freeleech ${monthEventCount === 1 ? "event" : "events"} in ${monthName(monthYear, month)}`
      }
      actions={
        <>
          {nav}
          <RangePills
            presets={VIEWS}
            value={view}
            onChange={(v) => {
              setView(v);
              setCard(null);
            }}
          />
        </>
      }
    >
      {view === "year" ? (
        <YearGrid year={year} coverage={coverage} today={dayKey(today)} openKey={card?.key ?? null} labelOf={labelOf} onToggle={toggleDay} />
      ) : (
        <MonthGrid
          year={monthYear}
          month={month}
          events={events}
          colors={colors}
          trackerMap={trackerMap}
          labelOf={labelOf}
          today={dayKey(today)}
          openKey={card?.key ?? null}
          onToggle={toggleDay}
          onOpenTracker={onOpenTracker}
        />
      )}

      {card &&
        createPortal(
          <DayCardPanel
            card={card}
            events={eventsOnDay(events, card.date)}
            trackerMap={trackerMap}
            labelOf={labelOf}
            onOpenTracker={(slug) => {
              card.trigger.focus();
              setCard(null);
              onOpenTracker(slug);
            }}
          />,
          document.body,
        )}
    </SectionCard>
  );
}

// ‹ label ›, with a button back to the present before them. The button is
// always laid out, just hidden while it isn't needed, so the arrows never move.
function Navigator({
  label,
  labelClass,
  backLabel,
  nextLabel,
  onBack,
  onNext,
  resetLabel,
  showReset,
  onReset,
}: {
  label: string;
  labelClass: string;
  backLabel: string;
  nextLabel: string;
  onBack: () => void;
  onNext: () => void;
  resetLabel: string;
  showReset: boolean;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="ghost" onClick={onReset} className={showReset ? "" : "invisible"} aria-hidden={!showReset} tabIndex={showReset ? undefined : -1}>
        {resetLabel}
      </Button>
      <IconButton size="sm" variant="ghost" icon={<ChevronLeftIcon />} aria-label={backLabel} onClick={onBack} />
      <span className={`${labelClass} text-center text-sm font-bold text-fg tabular-nums`}>{label}</span>
      <IconButton size="sm" variant="ghost" icon={<ChevronRightIcon />} aria-label={nextLabel} onClick={onNext} />
    </div>
  );
}

// A new year or month fades in, so it doesn't just snap into place.
function FadeIn({ id, className, style, children }: { id: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <motion.div key={id} initial={{ opacity: 0.35 }} animate={{ opacity: 1 }} transition={{ duration: 0.18, ease: "easeOut" }} className={className} style={style}>
      {children}
    </motion.div>
  );
}

function YearGrid({
  year,
  coverage,
  today,
  openKey,
  labelOf,
  onToggle,
}: {
  year: number;
  coverage: Map<string, TrackerEvent[]>;
  today: string;
  openKey: string | null;
  labelOf: (slug: string) => string;
  onToggle: (date: Date, el: HTMLElement) => void;
}) {
  const weeks = useMemo(() => yearWeeks(year), [year]);
  // A month's name over the week holding its 1st.
  const monthLabels = weeks.map((week) => {
    const first = week.find((d) => d.inYear && d.date.getDate() === 1);
    return first ? MONTHS[first.date.getMonth()] : "";
  });
  return (
    <>
      <div className="overflow-x-auto">
        <FadeIn
          id={String(year)}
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
              openKey={openKey}
              labelOf={labelOf}
              onToggle={onToggle}
            />
          ))}
        </FadeIn>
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
    </>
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
  onToggle: (date: Date, el: HTMLElement) => void;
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
            data-day-trigger
            onClick={(e) => onToggle(date, e.currentTarget)}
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

interface MonthProps {
  events: TrackerEvent[];
  colors: Map<string, string>;
  trackerMap: Map<string, Tracker>;
  labelOf: (slug: string) => string;
  today: string;
  openKey: string | null;
  onToggle: (date: Date, el: HTMLElement) => void;
  onOpenTracker: (trackerSlug: string) => void;
}

function MonthGrid({ year, month, ...rest }: MonthProps & { year: number; month: number }) {
  const weeks = useMemo(() => monthWeeks(year, month), [year, month]);
  return (
    <div className="overflow-x-auto">
      <FadeIn id={`${year}-${month}`} className="min-w-[640px]">
        <div className="grid grid-cols-7 pb-1.5">
          {WEEKDAY_NAMES.map((name) => (
            <span key={name} className="px-2 text-3xs font-semibold uppercase tracking-wider text-fg-subtle">
              {name}
            </span>
          ))}
        </div>
        <div className="rounded-xl border border-line overflow-hidden divide-y divide-line-subtle">
          {weeks.map((week) => (
            <MonthWeek key={dayKey(week[0].date)} week={week} {...rest} />
          ))}
        </div>
      </FadeIn>
    </div>
  );
}

// Bar outlines by state: solid while running, dashed while upcoming, quieter
// once ended. Full class names so Tailwind can find them.
const BAR_STATE: Record<TrackerEventState, string> = {
  active: "ring-1 ring-inset ring-tone",
  scheduled: "border border-dashed border-tone",
  ended: "ring-1 ring-inset ring-tone-line",
};

// One week: seven day cells, with each event's part of the week drawn across
// them as a bar in its tracker's colour. Bars past the third row fold into
// "+N more" on each day they cover.
function MonthWeek({ week, events, colors, trackerMap, labelOf, today, openKey, onToggle, onOpenTracker }: MonthProps & { week: MonthDay[] }) {
  const segments = useMemo(() => weekSegments(events, week[0].date), [events, week]);
  const hidden = week.map((_, col) => segments.filter((s) => s.lane >= LANES && s.startCol <= col && col < s.startCol + s.span).length);

  return (
    <div className="relative grid grid-cols-7 divide-x divide-line-subtle" style={{ height: WEEK_PX }}>
      {week.map(({ date, inMonth }, col) => {
        const key = dayKey(date);
        const hasEvents = segments.some((s) => s.startCol <= col && col < s.startCol + s.span);
        const ring = key === openKey ? "ring-2 ring-accent" : key === today ? "ring-2 ring-danger" : "";
        const number = (
          <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-semibold tabular-nums ${ring} ${inMonth ? "text-fg-secondary" : "text-fg-subtle"}`}>
            {date.getDate()}
          </span>
        );
        return (
          <div key={key} className={`relative p-1 ${inMonth ? "" : "bg-well"}`}>
            {hasEvents ? (
              <button
                type="button"
                data-day-trigger
                onClick={(e) => onToggle(date, e.currentTarget)}
                aria-expanded={key === openKey}
                aria-label={`Freeleech on ${formatDate(date)}`}
                title={`Show freeleech on ${formatDate(date)}`}
                className="rounded-full cursor-pointer hover:bg-muted transition-colors"
              >
                {number}
              </button>
            ) : (
              number
            )}
            {hidden[col] > 0 && (
              <button
                type="button"
                data-day-trigger
                onClick={(e) => onToggle(date, e.currentTarget)}
                className="absolute left-1 bottom-1 px-1.5 rounded text-2xs font-semibold text-fg-muted hover:text-fg hover:bg-muted transition-colors cursor-pointer"
              >
                +{hidden[col]} more
              </button>
            )}
          </div>
        );
      })}

      {segments
        .filter((s) => s.lane < LANES)
        .map((s) => {
          const e = s.event;
          const tracker = trackerMap.get(e.tracker_slug);
          const insetLeft = s.continuesBefore ? 0 : 3;
          const insetRight = s.continuesAfter ? 0 : 3;
          return (
            <button
              key={e.id}
              type="button"
              onClick={() => onOpenTracker(e.tracker_slug)}
              title={`${tracker?.name ?? e.tracker_slug} · ${TRACKER_EVENT_KIND_LABELS[e.kind]} · ${STATE_CHIPS[e.state].label}: ${formatDate(e.starts_at, true)} → ${eventEnd(e)}`}
              className={`absolute flex items-center px-1.5 rounded-md text-2xs font-semibold truncate bg-tone-soft text-tone-fg hover:bg-tone-line transition-colors cursor-pointer ${BAR_STATE[e.state]} ${s.continuesBefore ? "rounded-l-none" : ""} ${s.continuesAfter ? "rounded-r-none" : ""}`}
              style={{
                ...toneStyle(colors.get(e.tracker_slug) ?? "var(--fg-muted)"),
                top: DAY_TOP_PX + s.lane * LANE_PX,
                height: LANE_PX - 4,
                left: `calc(${(s.startCol / 7) * 100}% + ${insetLeft}px)`,
                width: `calc(${(s.span / 7) * 100}% - ${insetLeft + insetRight}px)`,
              }}
            >
              <span className="truncate">
                {labelOf(e.tracker_slug)} · {TRACKER_EVENT_KIND_SHORT[e.kind]}
              </span>
            </button>
          );
        })}
    </div>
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
  const panelRef = useRef<HTMLDivElement>(null);
  // The card is drawn at the end of the page, out of the Tab order, so focus
  // moves into it as it opens and stays inside until it closes.
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, []);
  const trapTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const buttons = [...(panelRef.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    if (buttons.length === 0) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - CARD_WIDTH / 2, window.innerWidth - CARD_WIDTH - 8));
  const below = rect.bottom + 260 < window.innerHeight;
  return (
    <div
      ref={panelRef}
      data-day-card
      role="dialog"
      onKeyDown={trapTab}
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
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onOpenTracker(e.tracker_slug)}
                title={`Show ${tracker?.name ?? e.tracker_slug}'s freeleech events`}
                className="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-muted transition-colors cursor-pointer"
              >
                <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-fg truncate">{labelOf(e.tracker_slug)}</span>
                    <span className="text-fg-secondary truncate">{TRACKER_EVENT_KIND_LABELS[e.kind]}</span>
                  </div>
                  <div className="text-2xs text-fg-muted tabular-nums truncate">
                    {formatDate(e.starts_at, true)} → {eventEnd(e)}
                  </div>
                </div>
                <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
