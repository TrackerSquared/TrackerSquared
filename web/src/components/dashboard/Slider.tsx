import type { ReactNode } from "react";
import type { SliderState } from "./useSlider";

// A row of `visible` equal columns that slides one column at a time, with an
// extra column either side to slide in from. `columns` holds visible + 2,
// first and last being those extras. State comes from useSlider.
export function SliderTrack({
  slider,
  columns,
  visible,
  className = "",
}: {
  slider: SliderState;
  columns: ReactNode[];
  visible: number;
  className?: string;
}) {
  const total = visible + 2;
  // One column as a share of the track, which is total columns wide.
  const step = 100 / total;
  return (
    <div className={`overflow-hidden ${className}`}>
      <div
        className="grid h-full"
        style={{
          width: `${(total / visible) * 100}%`,
          gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`,
          transform: `translateX(-${step * (1 + slider.sliding)}%)`,
          transition: slider.sliding ? "transform 280ms cubic-bezier(0.16, 1, 0.3, 1)" : "none",
        }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget) slider.onSlideEnd();
        }}
      >
        {columns.map((content, i) => {
          const offscreen = i === 0 || i === total - 1;
          return (
            <div key={i} className="min-w-0 h-full" inert={offscreen} aria-hidden={offscreen || undefined}>
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const ARROW_PATHS = { previous: "M15.75 19.5 8.25 12l7.5-7.5", next: "m8.25 4.5 7.5 7.5-7.5 7.5" };

// A previous or next button floating over the edge of the slider.
export function SliderArrow({ slider, direction, label }: { slider: SliderState; direction: "previous" | "next"; label: string }) {
  return (
    <button
      type="button"
      onClick={direction === "previous" ? slider.previous : slider.next}
      aria-label={label}
      className={`absolute top-1/2 -translate-y-1/2 z-10 inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-500 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer ${
        direction === "previous" ? "left-1.5" : "right-1.5"
      }`}
    >
      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d={ARROW_PATHS[direction]} />
      </svg>
    </button>
  );
}
