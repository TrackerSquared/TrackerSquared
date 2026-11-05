import { useMemo, useState, type ReactNode } from "react";
import ReactGridLayout, { useContainerWidth, verticalCompactor, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import {
  GRID_COLS,
  GRID_GAP,
  ROW_HEIGHT,
  WIDGET_SPECS,
  applyGridChange,
  hideWidget,
  showWidget,
  stackOrder,
  tileHeightPx,
  type DashboardLayout,
  type GridSize,
  type WidgetPlacement,
} from "./layout";
import { WIDGETS } from "./registry";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { PLUS_ICON } from "../ui/sectionIcons";

// On a phone, tiles stack and render at this narrow width.
const STACKED_SIZE_W = 4;

interface DashboardGridProps {
  layout: DashboardLayout;
  editing: boolean;
  // Phones: one column in layout order, no editing.
  stacked: boolean;
  onLayoutChange: (layout: DashboardLayout) => void;
  renderWidget: (placement: WidgetPlacement, size: GridSize) => ReactNode;
  className?: string;
}

// The dashboard grid. Tiles float up to fill gaps. In edit mode they can be
// dragged from anywhere and resized from the corner, snapping to the grid,
// within each widget's limits; hidden widgets wait in a tray below.
export function DashboardGrid({ layout, editing, stacked, onLayoutChange, renderWidget, className = "" }: DashboardGridProps) {
  const { width, containerRef, mounted } = useContainerWidth();
  // The size of the tile being resized, so its widget can adapt as you drag
  // rather than only when you let go.
  const [resizing, setResizing] = useState<{ id: string; size: GridSize } | null>(null);
  const sizeOf = (p: WidgetPlacement): GridSize => (resizing?.id === p.id ? resizing.size : { w: p.w, h: p.h });
  const visible = useMemo(() => layout.filter((p) => !p.hidden), [layout]);
  const hidden = layout.filter((p) => p.hidden);

  const gridLayout = useMemo<Layout>(
    () =>
      visible.map((p) => {
        const { min, max } = WIDGET_SPECS[p.id];
        return { i: p.id, x: p.x, y: p.y, w: p.w, h: p.h, minW: min.w, minH: min.h, maxW: max.w, maxH: max.h };
      }),
    [visible]
  );

  if (stacked) {
    return (
      <div className={`space-y-4 ${className}`}>
        {stackOrder(layout).map((p) => (
          <div key={p.id} style={{ height: tileHeightPx(p.h) }}>
            {renderWidget(p, { w: Math.min(p.w, STACKED_SIZE_W), h: p.h })}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div ref={containerRef} className={className}>
        {mounted && (
          <ReactGridLayout
            width={width}
            layout={gridLayout}
            gridConfig={{ cols: GRID_COLS, rowHeight: ROW_HEIGHT, margin: [GRID_GAP, GRID_GAP], containerPadding: [0, 0] }}
            dragConfig={{ enabled: editing, cancel: ".tile-no-drag" }}
            resizeConfig={{ enabled: editing, handles: ["se"] }}
            compactor={verticalCompactor}
            onResize={(_layout, _old, item) => {
              if (item && (item.w !== resizing?.size.w || item.h !== resizing?.size.h || item.i !== resizing?.id)) {
                setResizing({ id: item.i, size: { w: item.w, h: item.h } });
              }
            }}
            onResizeStop={() => setResizing(null)}
            onLayoutChange={(items) => {
              const next = applyGridChange(layout, items);
              if (next !== layout) onLayoutChange(next);
            }}
            className={editing ? "dashboard-editing" : ""}
          >
            {visible.map((p) => (
              <div key={p.id}>
                <GridTile placement={p} size={sizeOf(p)} editing={editing} onHide={() => onLayoutChange(hideWidget(layout, p.id))}>
                  {renderWidget(p, sizeOf(p))}
                </GridTile>
              </div>
            ))}
          </ReactGridLayout>
        )}
      </div>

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

interface GridTileProps {
  placement: WidgetPlacement;
  size: GridSize;
  editing: boolean;
  onHide: () => void;
  children: ReactNode;
}

// One tile. While editing, the whole tile is the drag handle and the widget
// stays visible (but can't be used), so you can see how it changes as you
// resize it. A small badge shows the size and a Hide button.
function GridTile({ placement, size, editing, onHide, children }: GridTileProps) {
  const title = WIDGETS[placement.id].title;
  return (
    <div
      className={`relative h-full rounded-2xl ${
        editing ? "ring-2 ring-blue-500/50 hover:ring-blue-500 cursor-grab active:cursor-grabbing select-none" : ""
      }`}
      title={editing ? `${title}: drag to move, pull the corner to resize` : undefined}
    >
      <div className="h-full" inert={editing}>
        {children}
      </div>

      {editing && (
        <div className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 pl-2 pr-0.5 py-0.5 rounded-lg bg-slate-900/85 dark:bg-slate-700/90 text-white shadow-md">
          <span className="text-[11px] font-semibold tabular-nums">
            {size.w}×{size.h}
          </span>
          <button
            type="button"
            onClick={onHide}
            aria-label={`Hide ${title}`}
            title={`Hide ${title}`}
            className="tile-no-drag inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold hover:bg-white/20 cursor-pointer"
          >
            Hide
          </button>
        </div>
      )}
    </div>
  );
}
