import { useRef, useState, useEffect, type FC } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Link } from "react-router-dom";
import type { TimelineEvent } from "../../../types/analytics";
import { springTransition, getEventBadgeInfo } from "./timelineVariants";
import { UnlockIcon, PerkUnlockIcon } from "../../tracker/ProgressionIcons";
import { trackerPath } from "../../../utils/trackers";

interface TimelineEventCardProps {
  event: TimelineEvent;
  position: "above" | "below";
  stemHeight: number;
  percent: number;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onDeleteEvent?: (eventId: number) => Promise<void>;
}

export const TimelineEventCard: FC<TimelineEventCardProps> = ({
  event,
  position,
  stemHeight,
  percent,
  isExpanded,
  onToggleExpand,
  onDeleteEvent,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isClosing, setIsClosing] = useState(false);
  const prevExpandedRef = useRef(isExpanded);

  // Keep zIndex elevated while closing so card collapses gracefully above neighbors
  useEffect(() => {
    if (prevExpandedRef.current && !isExpanded) {
      setIsClosing(true);
      const timer = setTimeout(() => setIsClosing(false), 240);
      return () => clearTimeout(timer);
    }
    prevExpandedRef.current = isExpanded;
  }, [isExpanded]);

  // Close expanded card on Escape key
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onToggleExpand();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isExpanded, onToggleExpand]);

  const badgeInfo = getEventBadgeInfo(event.type);

  const getEventIcon = () => {
    switch (event.type) {
      case "promotion":
        return (
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
          </svg>
        );
      case "demotion":
        return (
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
          </svg>
        );
      case "milestone":
        return (
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0" />
          </svg>
        );
      case "join":
        return (
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
          </svg>
        );
      default:
        return (
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
          </svg>
        );
    }
  };

  const formattedDate = event.timestamp.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  const formattedFullDateTime = event.timestamp.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    };
  }, []);

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!event.rawEventId || !onDeleteEvent) return;

    if (!isConfirmingDelete) {
      setIsConfirmingDelete(true);
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = setTimeout(() => {
        setIsConfirmingDelete(false);
      }, 3500);
      return;
    }

    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    setIsConfirmingDelete(false);
    await onDeleteEvent(event.rawEventId);
  };

  // Compact card is always centered on its stem (x: "-50%")
  const compactTransformOrigin =
    position === "above" ? "bottom center" : "top center";

  // Edge-aware horizontal alignment for the wider expanded card so it never clips canvas sides
  let expandedXOffset = "-50%";
  let expandedOriginX = "center";
  if (percent < 15) {
    expandedXOffset = "-15%";
    expandedOriginX = "left";
  } else if (percent > 85) {
    expandedXOffset = "-85%";
    expandedOriginX = "right";
  }

  const expandedTransformOrigin =
    position === "above" ? `bottom ${expandedOriginX}` : `top ${expandedOriginX}`;

  return (
    <div
      ref={cardRef}
      className="absolute select-none pointer-events-auto"
      style={{
        left: 0,
        bottom: position === "above" ? `${stemHeight}px` : undefined,
        top: position === "below" ? `${stemHeight}px` : undefined,
        zIndex: isExpanded || isClosing ? 50 : 20,
      }}
    >
      <AnimatePresence initial={false}>
        {!isExpanded ? (
          /* --- LOWKEY COMPACT CARD --- */
          <motion.div
            key="compact"
            initial={{ opacity: 0, scale: 0.92, x: "-50%" }}
            animate={{ opacity: 1, scale: 1, x: "-50%" }}
            exit={{
              opacity: 0,
              scale: 0.92,
              x: "-50%",
              transition: { duration: 0.15, ease: "easeOut" },
            }}
            whileHover={{ scale: 1.04 }}
            transition={springTransition}
            style={{
              position: "absolute",
              left: 0,
              bottom: position === "above" ? 0 : undefined,
              top: position === "below" ? 0 : undefined,
              transformOrigin: compactTransformOrigin,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand();
            }}
            className="w-40 sm:w-44 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md text-left backdrop-blur-xs cursor-pointer select-none"
          >
            {/* Row 1: Tracker dot & Abbr + Date */}
            <div className="flex items-center justify-between gap-1 mb-0.5 whitespace-nowrap">
              <div className="flex items-center gap-1.5 min-w-0">
                {event.color && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: event.color }}
                  />
                )}
                <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 truncate">
                  {event.trackerAbbr || event.trackerName}
                </span>
              </div>
              <span className="text-[9px] text-slate-400 dark:text-slate-500 font-medium shrink-0">
                {formattedDate}
              </span>
            </div>

            {/* Row 2: Micro Icon & Title */}
            <div className="flex items-center gap-1 min-w-0 whitespace-nowrap">
              <span className={`p-0.5 rounded text-[9px] shrink-0 ${badgeInfo.bgClass}`}>
                {getEventIcon()}
              </span>
              <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate leading-tight">
                {event.title}
              </span>
            </div>
          </motion.div>
        ) : (
          /* --- EXPANDED CARD IN-PLACE ON TIMELINE --- */
          <motion.div
            key="expanded"
            initial={{ opacity: 0, scale: 0.92, x: expandedXOffset }}
            animate={{ opacity: 1, scale: 1, x: expandedXOffset }}
            exit={{
              opacity: 0,
              scale: 0.92,
              x: expandedXOffset,
              transition: { duration: 0.15, ease: "easeOut" },
            }}
            transition={springTransition}
            style={{
              position: "absolute",
              left: 0,
              bottom: position === "above" ? 0 : undefined,
              top: position === "below" ? 0 : undefined,
              transformOrigin: expandedTransformOrigin,
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-72 sm:w-80 rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl ring-1 ring-slate-900/10 dark:ring-white/10 text-left select-none"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 mb-1 whitespace-nowrap">
                  {event.color && (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: event.color }}
                    />
                  )}
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">
                    {event.trackerName}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-semibold border ${badgeInfo.bgClass}`}
                  >
                    {getEventIcon()}
                    <span>{badgeInfo.label}</span>
                  </span>
                </div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {event.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand();
                }}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Details Body */}
            <div className="py-2.5 space-y-2 text-[11px]">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400 dark:text-slate-500 font-medium">Timestamp:</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {formattedFullDateTime}
                </span>
              </div>

              {event.fromGroup && event.toGroup && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="text-slate-400 dark:text-slate-500 font-medium">Transition:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {event.fromGroup} → <span className="text-blue-600 dark:text-blue-400">{event.toGroup}</span>
                  </span>
                </div>
              )}

              {event.tier !== undefined && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="text-slate-400 dark:text-slate-500 font-medium">Tier:</span>
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Tier {event.tier}
                  </span>
                </div>
              )}

              {event.subtitle && !event.fromGroup && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="text-slate-400 dark:text-slate-500 font-medium">Info:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                    {event.subtitle}
                  </span>
                </div>
              )}

              {event.description && (
                <p className="text-[10px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-2 leading-relaxed">
                  {event.description}
                </p>
              )}

              {/* Unlocks / Perks */}
              {event.perks && event.perks.length > 0 && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    <PerkUnlockIcon className="w-3 h-3 text-amber-500" />
                    <span>Perks Unlocked:</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {event.perks.map((perk, pIdx) => (
                      <span
                        key={pIdx}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200/50 dark:border-amber-800/40"
                      >
                        <UnlockIcon unlockType={perk.type} className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                        <span>
                          {perk.title}
                          {perk.count ? ` (${perk.count})` : ""}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              {event.trackerSlug ? (
                <Link
                  to={`${trackerPath({ slug: event.trackerSlug })}?tab=progression`}
                  className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 inline-flex items-center gap-1 hover:underline"
                >
                  <span>Career Details</span>
                  <span>→</span>
                </Link>
              ) : (
                <span />
              )}

              {event.rawEventId && onDeleteEvent && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className={`w-6 h-6 flex items-center justify-center rounded cursor-pointer transition-colors shrink-0 ${
                    isConfirmingDelete
                      ? "bg-rose-600 text-white shadow-xs"
                      : "text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  }`}
                  title={isConfirmingDelete ? "Click tick to confirm deletion" : "Delete Event"}
                >
                  {isConfirmingDelete ? (
                    <svg className="w-3.5 h-3.5 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                    </svg>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
