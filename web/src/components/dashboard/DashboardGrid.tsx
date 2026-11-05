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
  setWidgetOptions,
  showWidget,
  stackOrder,
  tileHeightPx,
  type DashboardLayout,
  type GridSize,
  type WidgetId,
  type WidgetPlacement,
} from "./layout";
import { WIDGETS } from "./registry";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { Drawer } from "../common/Drawer";
import type { TrackerWithStats } from "../../types/tracker";
import { PLUS_ICON } from "../ui/sectionIcons";

// On a phone, tiles stack and render at this narrow width.
const STACKED_SIZE_W = 4;

interface DashboardGridProps {
  layout: DashboardLayout;
  editing: boolean;
  // Phones: one column in layout order, no editing.
  stacked: boolean;
  onLayoutChange: (layout: DashboardLayout) => void;
  // The tallest a widget may be at a width, below its spec's max, when that
  // depends on the data. Leave out until the data has loaded.
  maxRows?: (id: WidgetId, w: number) => number | undefined;
  // What widgets' settings panels need.
  trackersWithStats: TrackerWithStats[];
  renderWidget: (placement: WidgetPlacement, size: GridSize) => ReactNode;
  className?: string;
}

// The dashboard grid. Tiles float up to fill gaps. In edit mode they can be
// dragged from anywhere and resized from the corner, snapping to the grid,
// within each widget's limits; hidden widgets wait in a tray below.
export function DashboardGrid({ layout, editing, stacked, onLayoutChange, maxRows, trackersWithStats, renderWidget, className = "" }: DashboardGridProps) {
  // The widget whose settings panel is open.
  const [customising, setCustomising] = useState<WidgetId | null>(null);
  const customised = customising ? layout.find((p) => p.id === customising) : undefined;
  const Editor = customising ? WIDGETS[customising].OptionsEditor : undefined;
  const { width, containerRef, mounted } = useContainerWidth();
  // The size of the tile being resized, so its widget can adapt as you drag
  // rather than only when you let go.
  const [resizing, setResizing] = useState<{ id: string; size: GridSize } | null>(null);
  const sizeOf = (p: WidgetPlacement): GridSize => (resizing?.id === p.id ? resizing.size : { w: p.w, h: p.h });
  // Heights capped by maxRows and widths by fitCols, so a widget never sits
  // bigger than its content needs; the grid then saves the capped size.
  const visible = useMemo(
    () =>
      layout
        .filter((p) => !p.hidden)
        .map((p) => {
          const cap = maxRows?.(p.id, p.w);
          const h = cap !== undefined && p.h > cap ? cap : p.h;
          const w = Math.min(p.w, WIDGETS[p.id].fitCols?.(h) ?? p.w);
          return h === p.h && w === p.w ? p : { ...p, w, h };
        }),
    [layout, maxRows]
  );
  const hidden = layout.filter((p) => p.hidden);

  const gridLayout = useMemo<Layout>(
    () =>
      visible.map((p) => {
        const { min, max } = WIDGET_SPECS[p.id];
        const maxH = Math.max(min.h, Math.min(max.h, maxRows?.(p.id, p.w) ?? max.h));
        const maxW = Math.max(min.w, Math.min(max.w, WIDGETS[p.id].fitCols?.(p.h) ?? max.w));
        return { i: p.id, x: p.x, y: p.y, w: p.w, h: p.h, minW: min.w, minH: min.h, maxW, maxH };
      }),
    [visible, maxRows]
  );

  if (stacked) {
    return (
      <div className={`space-y-4 ${className}`}>
        {stackOrder(visible).map((p) => (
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
                <GridTile
                  placement={p}
                  size={sizeOf(p)}
                  editing={editing}
                  onHide={() => onLayoutChange(hideWidget(layout, p.id))}
                  onCustomise={WIDGETS[p.id].OptionsEditor ? () => setCustomising(p.id) : undefined}
                >
                  {renderWidget(p, sizeOf(p))}
                </GridTile>
              </div>
            ))}
          </ReactGridLayout>
        )}
      </div>

      <Drawer
        isOpen={Boolean(Editor && customised)}
        onClose={() => setCustomising(null)}
        title={customising ? `Customise ${WIDGETS[customising].title}` : ""}
        description={customising ? WIDGETS[customising].description : undefined}
        width="md"
      >
        <div className="flex-1 overflow-y-auto p-6">
          {Editor && customised && (
            <Editor
              options={customised.options}
              onChange={(options) => onLayoutChange(setWidgetOptions(layout, customised.id, options))}
              trackersWithStats={trackersWithStats}
            />
          )}
        </div>
      </Drawer>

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
  // Opens the widget's settings, for widgets that have some.
  onCustomise?: () => void;
  children: ReactNode;
}

// One tile. While editing, the whole tile is the drag handle and the widget
// stays visible (but can't be used), so you can see how it changes as you
// resize it. A small badge shows the size and a Hide button.
function GridTile({ placement, size, editing, onHide, onCustomise, children }: GridTileProps) {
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
        <div className="absolute top-2 right-2 z-10 inline-flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-slate-900/85 dark:bg-slate-700/90 text-white shadow-md">
          {size.w > 1 && (
            <span className="text-[11px] font-semibold tabular-nums pr-0.5">
              {size.w}×{size.h}
            </span>
          )}
          {onCustomise && (
            <button
              type="button"
              onClick={onCustomise}
              aria-label={`Customise ${title}`}
              title={`Choose what ${title} shows`}
              className="tile-no-drag inline-flex items-center p-1 rounded-md hover:bg-white/20 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={onHide}
            aria-label={`Hide ${title}`}
            title={`Hide ${title}`}
            className="tile-no-drag inline-flex items-center p-1 rounded-md hover:bg-white/20 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
