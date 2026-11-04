import { useRef, useState, useMemo, useEffect, type FC } from "react";
import { motion } from "motion/react";
import type { TimelineEvent } from "../../../types/analytics";
import { TimelineEventCard } from "./TimelineEventCard";
import {
  railVariants,
  timelineTicksContainerVariants,
  tickItemVariants,
  stemVariants,
  nodePointVariants,
  beaconPulseVariants,
  getEventBadgeInfo,
} from "./timelineVariants";

interface HorizontalTimelineCanvasProps {
  events: TimelineEvent[];
  startDate: Date;
  endDate: Date;
  onDeleteEvent?: (eventId: number) => Promise<void>;
}

interface LaneState {
  side: "above" | "below";
  level: number;
  stemHeight: number;
  lastRightPixel: number;
}

export const HorizontalTimelineCanvas: FC<HorizontalTimelineCanvasProps> = ({
  events,
  startDate,
  endDate,
  onDeleteEvent,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [closingEventId, setClosingEventId] = useState<string | null>(null);

  const toggleEventExpand = (eventId: string) => {
    if (expandedEventId === eventId) {
      setExpandedEventId(null);
      setClosingEventId(eventId);
      setTimeout(() => setClosingEventId(null), 260);
    } else {
      if (expandedEventId) {
        setClosingEventId(expandedEventId);
        setTimeout(() => setClosingEventId(null), 260);
      }
      setExpandedEventId(eventId);
    }
  };

  // Click-and-drag navigation state
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);
  const hasInitiallyScrolledRef = useRef(false);

  const startTime = startDate.getTime();
  const endTime = endDate.getTime();
  const totalDuration = Math.max(1, endTime - startTime);

  // Calculate total months in continuous history
  const totalMonths = useMemo(() => {
    const years = endDate.getFullYear() - startDate.getFullYear();
    const months = endDate.getMonth() - startDate.getMonth();
    return Math.max(6, years * 12 + months + 1);
  }, [startDate, endDate]);

  // Proportional continuous canvas width (generous spacing for cards, less reactive to event count)
  const canvasWidth = useMemo(() => {
    const monthBased = totalMonths * 120;
    const eventBased = events.length * 60;
    return Math.max(1500, Math.max(monthBased, eventBased));
  }, [totalMonths, events.length]);

  const [nowTime] = useState(() => Date.now());
  const isNowInRange = nowTime >= startTime && nowTime <= endTime;
  const nowPercent = useMemo(() => {
    if (!isNowInRange) return null;
    return Math.max(2, Math.min(98, ((nowTime - startTime) / totalDuration) * 100));
  }, [isNowInRange, nowTime, startTime, totalDuration]);

  // Generate continuous month markers
  const monthTicks = useMemo(() => {
    const ticks: Array<{
      date: Date;
      percent: number;
      label: string;
      year?: string;
    }> = [];

    const current = new Date(startDate);
    current.setDate(1);
    current.setHours(0, 0, 0, 0);

    let lastYear = -1;

    while (current.getTime() <= endTime) {
      if (current.getTime() >= startTime) {
        const pct = ((current.getTime() - startTime) / totalDuration) * 100;
        if (pct >= 0 && pct <= 100) {
          const currentYear = current.getFullYear();
          const isNewYear = currentYear !== lastYear || current.getMonth() === 0;
          ticks.push({
            date: new Date(current),
            percent: pct,
            label: current.toLocaleString(undefined, { month: "short" }),
            year: isNewYear ? currentYear.toString() : undefined,
          });
          lastYear = currentYear;
        }
      }
      current.setMonth(current.getMonth() + 1);
    }
    return ticks;
  }, [startDate, startTime, endTime, totalDuration]);

  // Smart Collision-Free Interval Packing for Lowkey Cards:
  // Level 1: stemHeight = 26px (card occupies 26px to 68px)
  // Level 2: stemHeight = 82px (card occupies 82px to 124px - 14px vertical clearance)
  // Level 3: stemHeight = 138px (card occupies 138px to 180px - 14px vertical clearance)
  const positionedEvents = useMemo(() => {
    const sorted = [...events].sort(
      (a, b) => a.timestamp.getTime() - b.timestamp.getTime()
    );

    const CARD_HALF_WIDTH = 88; // ~176px width for lowkey compact card
    const MIN_HORIZONTAL_GAP = 14;
    const minPixelX = CARD_HALF_WIDTH + 16;
    const maxPixelX = canvasWidth - CARD_HALF_WIDTH - 16;

    const lanes: LaneState[] = [
      { side: "above", level: 1, stemHeight: 26, lastRightPixel: -9999 },
      { side: "below", level: 1, stemHeight: 26, lastRightPixel: -9999 },
      { side: "above", level: 2, stemHeight: 82, lastRightPixel: -9999 },
      { side: "below", level: 2, stemHeight: 82, lastRightPixel: -9999 },
      { side: "above", level: 3, stemHeight: 138, lastRightPixel: -9999 },
      { side: "below", level: 3, stemHeight: 138, lastRightPixel: -9999 },
    ];

    let lastSidePreference: "above" | "below" = "below";
    const result: Array<{
      event: TimelineEvent;
      percent: number;
      position: "above" | "below";
      stemHeight: number;
    }> = [];

    for (const event of sorted) {
      const rawPct = ((event.timestamp.getTime() - startTime) / totalDuration) * 100;
      const rawPixelX = (rawPct / 100) * canvasWidth;
      const pixelX = Math.max(minPixelX, Math.min(maxPixelX, rawPixelX));
      const clampedPct = (pixelX / canvasWidth) * 100;
      const cardLeft = pixelX - CARD_HALF_WIDTH;
      const cardRight = pixelX + CARD_HALF_WIDTH;

      // Smart lane selection
      let chosenLane: LaneState | null = null;

      for (const lvl of [1, 2, 3]) {
        const freeLanes = lanes.filter(
          (l) => l.level === lvl && cardLeft >= l.lastRightPixel + MIN_HORIZONTAL_GAP
        );

        if (freeLanes.length === 2) {
          const preferredSide: "above" | "below" =
            lastSidePreference === "above" ? "below" : "above";
          chosenLane = freeLanes.find((l) => l.side === preferredSide) || freeLanes[0];
          break;
        } else if (freeLanes.length === 1) {
          chosenLane = freeLanes[0];
          break;
        }
      }

      if (!chosenLane) {
        let maxClearance = -Infinity;
        for (const l of lanes) {
          const clearance = cardLeft - l.lastRightPixel;
          if (clearance > maxClearance) {
            maxClearance = clearance;
            chosenLane = l;
          }
        }
        if (!chosenLane) chosenLane = lanes[0];
      }

      chosenLane.lastRightPixel = cardRight;
      lastSidePreference = chosenLane.side;

      result.push({
        event,
        percent: clampedPct,
        position: chosenLane.side,
        stemHeight: chosenLane.stemHeight,
      });
    }

    return result;
  }, [events, startTime, totalDuration, canvasWidth]);

  // Auto-scroll to "Today" strictly once on initial mount
  useEffect(() => {
    if (hasInitiallyScrolledRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const timer = setTimeout(() => {
      if (hasInitiallyScrolledRef.current || !scrollContainerRef.current) return;
      hasInitiallyScrolledRef.current = true;

      const c = scrollContainerRef.current;
      if (nowPercent !== null) {
        const targetScroll = (canvasWidth * nowPercent) / 100 - c.clientWidth / 2;
        c.scrollTo({
          left: Math.max(0, targetScroll),
          behavior: "smooth",
        });
      } else {
        c.scrollTo({
          left: c.scrollWidth - c.clientWidth,
          behavior: "smooth",
        });
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [canvasWidth, nowPercent]);

  // Click-and-drag horizontal panning handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input")) return;

    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    setIsDragging(true);

    const container = scrollContainerRef.current;
    if (!container) return;
    startXRef.current = e.pageX - container.offsetLeft;
    scrollLeftRef.current = container.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const x = e.pageX - container.offsetLeft;
    const walk = x - startXRef.current;
    if (Math.abs(walk) > 4) {
      hasDraggedRef.current = true;
    }
    container.scrollLeft = scrollLeftRef.current - walk;
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    setIsDragging(false);
    setTimeout(() => {
      hasDraggedRef.current = false;
    }, 60);
  };

  const handleMouseLeave = () => {
    isDraggingRef.current = false;
    setIsDragging(false);
    setTimeout(() => {
      hasDraggedRef.current = false;
    }, 60);
  };

  const handleCanvasBackgroundClick = () => {
    if (hasDraggedRef.current) return;
    if (expandedEventId) {
      setClosingEventId(expandedEventId);
      setTimeout(() => setClosingEventId(null), 260);
      setExpandedEventId(null);
    }
  };

  return (
    <div className="relative rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 shadow-inner">

      {/* Continuous Side-Scrolling & Click-and-Drag Canvas */}
      <div
        ref={scrollContainerRef}
        onClick={handleCanvasBackgroundClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        className={`w-full overflow-x-auto overflow-y-hidden py-8 px-8 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 select-none ${
          isDragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {/* Continuous Canvas Track */}
        <div
          className="relative h-[620px]"
          style={{ width: `${canvasWidth}px` }}
        >
          {/* 1. Background Continuous Month Grid Markers */}
          <motion.div
            variants={timelineTicksContainerVariants}
            initial="hidden"
            animate="visible"
            className="absolute inset-0 pointer-events-none"
          >
            {monthTicks.map((tick, i) => (
              <motion.div
                key={i}
                variants={tickItemVariants}
                className="absolute top-0 bottom-0 flex flex-col justify-between items-center"
                style={{
                  left: `${tick.percent}%`,
                  transform: "translateX(-50%)",
                }}
              >
                {/* Top Month & Year Label */}
                <div className="flex flex-col items-center text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                  {tick.year && (
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {tick.year}
                    </span>
                  )}
                  <span>{tick.label}</span>
                </div>

                {/* Subtle Vertical Divider Line */}
                <div className="w-px h-full bg-slate-200/50 dark:bg-slate-800/40 my-3" />

                {/* Bottom Month Label */}
                <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                  {tick.label}
                </div>
              </motion.div>
            ))}
          </motion.div>

          {/* 2. "Now / Today" Beacon Line */}
          {isNowInRange && nowPercent !== null && (
            <div
              className="absolute top-0 bottom-0 pointer-events-none z-10"
              style={{
                left: `${nowPercent}%`,
                transform: "translateX(-50%)",
              }}
            >
              {/* Top Beacon Badge */}
              <div className="absolute top-2 -translate-x-1/2 left-1/2 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold shadow-md shadow-blue-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>Today</span>
              </div>

              {/* Vertical Dashed Line */}
              <div className="w-px h-full bg-blue-500/50 dark:bg-blue-400/50 border-r border-dashed border-blue-500/70" />

              {/* Central Beacon Pulse Circle */}
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2">
                <motion.div
                  variants={beaconPulseVariants}
                  initial="initial"
                  animate="animate"
                  className="w-4 h-4 rounded-full bg-blue-500/30 ring-2 ring-blue-500"
                />
              </div>
            </div>
          )}

          {/* 3. Central Spine / Rail */}
          <motion.div
            variants={railVariants}
            initial="hidden"
            animate="visible"
            className="absolute top-1/2 left-0 right-0 h-1.5 -translate-y-1/2 bg-gradient-to-r from-slate-200 via-slate-300 to-slate-200 dark:from-slate-800 dark:via-slate-700 dark:to-slate-800 rounded-full shadow-sm z-10"
          />

          {/* 4. LAYER 1: STEMS AND DOTS LAYER (z-index: 10)
                 Rendered strictly BEHIND the cards layer so stems never cross over cards */}
          <div className="absolute inset-0 pointer-events-none z-10">
            {positionedEvents.map((item) => {
              const badgeInfo = getEventBadgeInfo(item.event.type);
              return (
                <div
                  key={`stem-${item.event.id}`}
                  className="absolute pointer-events-auto"
                  style={{
                    left: `${item.percent}%`,
                    top: "50%",
                  }}
                >
                  {/* Node Dot on rail - wrapped so Motion's scale animation cannot override centering translate */}
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer z-15"
                    style={{ left: 0, top: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasDraggedRef.current) return;
                      toggleEventExpand(item.event.id);
                    }}
                  >
                    <motion.div
                      variants={nodePointVariants}
                      initial="hidden"
                      animate="visible"
                      whileHover="hover"
                      className={`w-3 h-3 rounded-full ring-4 shadow-xs ${badgeInfo.nodeClass}`}
                    />
                  </div>

                  {/* Stem connector line - wrapped with -translate-x-1/2 so stem line is perfectly centered on dot */}
                  <div
                    className="absolute -translate-x-1/2 pointer-events-none z-10"
                    style={{
                      left: 0,
                      width: "2px",
                      height: `${item.stemHeight}px`,
                      bottom: item.position === "above" ? "0px" : undefined,
                      top: item.position === "below" ? "0px" : undefined,
                    }}
                  >
                    <motion.div
                      variants={stemVariants}
                      custom={item.position}
                      initial="hidden"
                      animate="visible"
                      className={`w-full h-full bg-gradient-to-b ${badgeInfo.stemGradient}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 5. LAYER 2: CARDS LAYER (z-index: 20, z-index: 50 when expanded)
                 Rendered in front of all stems with layout spring morphing */}
          <div className="absolute inset-0 pointer-events-none z-20">
            {positionedEvents.map((item) => (
              <div
                key={`card-wrap-${item.event.id}`}
                className="absolute"
                style={{
                  left: `${item.percent}%`,
                  top: "50%",
                  zIndex:
                    expandedEventId === item.event.id || closingEventId === item.event.id
                      ? 50
                      : 20,
                }}
              >
                <TimelineEventCard
                  event={item.event}
                  position={item.position}
                  stemHeight={item.stemHeight}
                  percent={item.percent}
                  isExpanded={expandedEventId === item.event.id}
                  onToggleExpand={() => {
                    if (hasDraggedRef.current) return;
                    toggleEventExpand(item.event.id);
                  }}
                  onDeleteEvent={onDeleteEvent}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
