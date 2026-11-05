import type { ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  allowedSizes,
  hideWidget,
  moveWidget,
  resizeWidget,
  showWidget,
  widgetRows,
  type DashboardLayout,
  type WidgetId,
  type WidgetPlacement,
  type WidgetSize,
} from "./layout";
import { WIDGETS, SIZE_CLASSES, rowClass } from "./registry";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { PLUS_ICON } from "../ui/sectionIcons";

const SIZE_LABELS: Record<WidgetSize, { label: string; title: string }> = {
  s: { label: "S", title: "Small: a third of the width" },
  m: { label: "M", title: "Medium: half the width" },
  l: { label: "L", title: "Large: two thirds of the width" },
  full: { label: "Full", title: "Full width" },
};

interface DashboardGridProps {
  layout: DashboardLayout;
  editing: boolean;
  onLayoutChange: (layout: DashboardLayout) => void;
  renderWidget: (placement: WidgetPlacement) => ReactNode;
  className?: string;
}

// The bento grid. Fixed row heights from tablet up so mixed-size tiles pack
// into a tidy grid; "dense" lets small tiles fill gaps left by big ones. In
// edit mode each tile can be dragged, resized or hidden, and hidden widgets
// wait in a tray underneath.
export function DashboardGrid({ layout, editing, onLayoutChange, renderWidget, className = "" }: DashboardGridProps) {
  const sensors = useSensors(
    // A short drag threshold, so clicks on the tile's buttons still register.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const visible = layout.filter((p) => !p.hidden);
  const hidden = layout.filter((p) => p.hidden);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) onLayoutChange(moveWidget(layout, active.id as WidgetId, over.id as WidgetId));
  };

  return (
    <div className="space-y-4">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={visible.map((p) => p.id)} strategy={rectSortingStrategy}>
          <div className={`grid grid-cols-12 gap-4 grid-flow-row-dense md:auto-rows-[4.5rem] ${className}`}>
            {visible.map((placement) => (
              <GridCell
                key={placement.id}
                placement={placement}
                editing={editing}
                onResize={(size) => onLayoutChange(resizeWidget(layout, placement.id, size))}
                onHide={() => onLayoutChange(hideWidget(layout, placement.id))}
              >
                {renderWidget(placement)}
              </GridCell>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {editing && (
        <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Hidden widgets</h2>
          {hidden.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">Everything is on the dashboard. Hide a tile to keep it here.</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {hidden.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{WIDGETS[p.id].title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{WIDGETS[p.id].description}</div>
                  </div>
                  <button type="button" onClick={() => onLayoutChange(showWidget(layout, p.id))} className={SECONDARY_BUTTON_CLASS}>
                    {PLUS_ICON}
                    Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

interface GridCellProps {
  placement: WidgetPlacement;
  editing: boolean;
  onResize: (size: WidgetSize) => void;
  onHide: () => void;
  children: ReactNode;
}

function GridCell({ placement, editing, onResize, onHide, children }: GridCellProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: placement.id,
    disabled: !editing,
  });
  const title = WIDGETS[placement.id].title;

  return (
    <div
      ref={setNodeRef}
      // Translate only: scaling would squash tiles of different sizes.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative min-w-0 ${SIZE_CLASSES[placement.size]} ${rowClass(widgetRows(placement))} ${
        isDragging ? "z-20 opacity-80" : ""
      }`}
    >
      {/* The widget can't be used while the layout is being edited. */}
      <div className="h-full" inert={editing}>
        {children}
      </div>

      {editing && (
        <div
          className={`absolute inset-0 rounded-2xl ring-2 bg-white/75 dark:bg-slate-950/75 backdrop-blur-[2px] flex flex-wrap items-center justify-center gap-2 p-2 ${
            isDragging ? "ring-blue-500 shadow-xl" : "ring-blue-500/50"
          }`}
        >
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Move ${title}`}
            title="Drag to move, or focus and use the arrow keys"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 shadow-xs cursor-grab active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <svg className="w-3.5 h-3.5 text-slate-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M7 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm0 6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm-1.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm-1.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 16a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z" />
            </svg>
            {title}
          </button>

          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" role="group" aria-label={`${title} size`}>
            {allowedSizes(placement.id).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onResize(size)}
                aria-pressed={placement.size === size}
                title={SIZE_LABELS[size].title}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  placement.size === size
                    ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {SIZE_LABELS[size].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onHide}
            aria-label={`Hide ${title}`}
            title="Hide this widget"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shadow-xs cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
            Hide
          </button>
        </div>
      )}
    </div>
  );
}
