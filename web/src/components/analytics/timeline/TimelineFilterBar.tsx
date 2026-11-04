import type { FC, ReactNode } from "react";
import { CustomSelect } from "../../common/CustomSelect";
import type { TimelineCategoryFilter } from "../../../types/analytics";
import type { Tracker } from "../../../types/tracker";
import { getTrackerColor } from "../../../utils/theme";

interface TimelineFilterBarProps {
  trackers: Tracker[];
  selectedTrackerId: number | "all";
  onSelectTracker: (trackerId: number | "all") => void;
  selectedCategory: TimelineCategoryFilter;
  onSelectCategory: (category: TimelineCategoryFilter) => void;
  counts: {
    all: number;
    promotions: number;
    demotions: number;
    milestones: number;
    joins: number;
  };
  trackerEventCounts: Record<number, number>;
}

// The tracker's colour on the timeline, or grey for "all".
function TrackerDot({ color }: { color: string | null }) {
  return (
    <span
      className={`w-2 h-2 rounded-full shrink-0 ${color ? "" : "bg-slate-400 dark:bg-slate-500"}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

export const TimelineFilterBar: FC<TimelineFilterBarProps> = ({
  trackers,
  selectedTrackerId,
  onSelectTracker,
  selectedCategory,
  onSelectCategory,
  counts,
  trackerEventCounts,
}) => {
  // Category definitions
  const categories: Array<{
    id: TimelineCategoryFilter;
    label: string;
    count: number;
    icon: ReactNode;
  }> = [
    {
      id: "all",
      label: "All Events",
      count: counts.all,
      icon: (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v11.25c0 .414-.336.75-.75.75H4.5a.75.75 0 01-.75-.75V6zM13.5 10.5a2.25 2.25 0 012.25-2.25h2.25a2.25 2.25 0 012.25 2.25V17.25c0 .414-.336.75-.75.75H14.25a.75.75 0 01-.75-.75V10.5z" />
        </svg>
      ),
    },
    {
      id: "promotions",
      label: "Promotions",
      count: counts.promotions,
      icon: (
        <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
        </svg>
      ),
    },
    {
      id: "demotions",
      label: "Demotions",
      count: counts.demotions,
      icon: (
        <svg className="w-3.5 h-3.5 text-rose-500" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      ),
    },
    {
      id: "milestones",
      label: "Milestones",
      count: counts.milestones,
      icon: (
        <svg className="w-3.5 h-3.5 text-purple-500" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0" />
        </svg>
      ),
    },
    {
      id: "joins",
      label: "Join Dates",
      count: counts.joins,
      icon: (
        <svg className="w-3.5 h-3.5 text-sky-500" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
        </svg>
      ),
    },
  ];

  const isFiltered = selectedTrackerId !== "all" || selectedCategory !== "all";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs select-none">
      {/* Left: Custom Dropdown Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <CustomSelect
          value={String(selectedTrackerId)}
          onChange={(v) => onSelectTracker(v === "all" ? "all" : Number(v))}
          heading="Filter by tracker"
          options={[
            { value: "all", label: "All Trackers", icon: <TrackerDot color={null} />, meta: counts.all },
            ...trackers.map((t, idx) => ({
              value: String(t.id),
              label: t.name,
              icon: <TrackerDot color={getTrackerColor(idx)} />,
              meta: trackerEventCounts[t.id] || 0,
            })),
          ]}
          highlighted={selectedTrackerId !== "all"}
          triggerClassName="max-w-56"
        />

        <CustomSelect<TimelineCategoryFilter>
          value={selectedCategory}
          onChange={onSelectCategory}
          heading="Filter by type"
          options={categories.map((cat) => ({ value: cat.id, label: cat.label, icon: cat.icon, meta: cat.count }))}
          highlighted={selectedCategory !== "all"}
        />

        {/* Clear Filters Button */}
        {isFiltered && (
          <button
            type="button"
            onClick={() => {
              onSelectTracker("all");
              onSelectCategory("all");
            }}
            className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition-colors"
          >
            Clear Filters
          </button>
        )}
      </div>
    </div>
  );
};
