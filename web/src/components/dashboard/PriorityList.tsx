import type { ReactNode } from "react";
import { Reorder, useDragControls } from "motion/react";

export interface PriorityItem<K extends string | number> {
  key: K;
  label: ReactNode;
  // When set, the row has a show/hide switch.
  shown?: boolean;
}

interface PriorityListProps<K extends string | number> {
  items: PriorityItem<K>[];
  // The keys in their new order.
  onReorder: (keys: K[]) => void;
  onToggle?: (key: K, shown: boolean) => void;
}

// A list put in order by dragging rows by their handle, or with the arrow
// buttons, most important first. Rows can also have a show/hide switch.
export function PriorityList<K extends string | number>({ items, onReorder, onToggle }: PriorityListProps<K>) {
  const keys = items.map((i) => i.key);
  const move = (index: number, by: -1 | 1) => {
    const next = [...keys];
    const [moved] = next.splice(index, 1);
    next.splice(index + by, 0, moved);
    onReorder(next);
  };

  return (
    <Reorder.Group axis="y" values={keys} onReorder={onReorder} className="space-y-1.5">
      {items.map((item, index) => (
        <PriorityRow
          key={item.key}
          item={item}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          onUp={() => move(index, -1)}
          onDown={() => move(index, 1)}
          onToggle={onToggle}
        />
      ))}
    </Reorder.Group>
  );
}

const ROW_BUTTON =
  "inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none cursor-pointer";

function PriorityRow<K extends string | number>({
  item,
  isFirst,
  isLast,
  onUp,
  onDown,
  onToggle,
}: {
  item: PriorityItem<K>;
  isFirst: boolean;
  isLast: boolean;
  onUp: () => void;
  onDown: () => void;
  onToggle?: (key: K, shown: boolean) => void;
}) {
  const controls = useDragControls();
  const hidden = item.shown === false;
  return (
    <Reorder.Item
      value={item.key}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 select-none"
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        aria-hidden
        tabIndex={-1}
        title="Drag to reorder"
        className="touch-none cursor-grab active:cursor-grabbing text-slate-400 px-0.5"
      >
        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
          <path d="M7 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm0 6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm-1.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm-1.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 16a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z" />
        </svg>
      </button>
      <div className={`min-w-0 flex-1 text-sm ${hidden ? "opacity-50" : ""}`}>{item.label}</div>
      <button type="button" className={ROW_BUTTON} onClick={onUp} disabled={isFirst} aria-label="Move up">
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
        </svg>
      </button>
      <button type="button" className={ROW_BUTTON} onClick={onDown} disabled={isLast} aria-label="Move down">
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
      {onToggle && item.shown !== undefined && (
        <input
          type="checkbox"
          checked={item.shown}
          onChange={(e) => onToggle(item.key, e.target.checked)}
          aria-label={item.shown ? "Shown: click to hide" : "Hidden: click to show"}
          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer"
        />
      )}
    </Reorder.Item>
  );
}
