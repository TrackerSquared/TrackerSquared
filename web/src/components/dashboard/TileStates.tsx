import type { ReactNode } from "react";
import { Skeleton } from "../ui/Skeleton";
import type { GridSize } from "./layout";
import { fitList, showsStatCards, statCardCount } from "./widgetSize";

// What a tile's body looks like once loaded, so its placeholder can match.
// Short tiles show StatCards whatever the shape, as the widgets do.
export type TileShape = "list" | "chart";

// A placeholder for a tile body while its data loads, shaped like what will
// replace it: a row of StatCards in a short tile, a FittedList's rows, or a
// headline figure over a chart. Goes in the real DashboardTile, so the header
// shows meanwhile.
export function TileSkeleton({ size, shape = "list" }: { size: GridSize; shape?: TileShape }) {
  if (showsStatCards(size)) return <StatCardsSkeleton w={size.w} />;
  if (shape === "chart") return <ChartSkeleton />;
  return <ListSkeleton h={size.h} />;
}

// As many StatCards as the widest list widget's four figures would show.
function StatCardsSkeleton({ w }: { w: number }) {
  const count = statCardCount(w, 4);
  return (
    <div aria-hidden className="grid h-full gap-2 p-3" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="min-w-0 flex flex-col justify-center gap-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-5 w-12" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      ))}
    </div>
  );
}

// A FittedList filled to the tile's height: avatar, a line and a shorter one.
function ListSkeleton({ h }: { h: number }) {
  const { slots } = fitList(h, Infinity);
  return (
    <ul aria-hidden className="grid grid-cols-1 h-full divide-y divide-slate-100 dark:divide-slate-800" style={{ gridTemplateRows: `repeat(${slots}, minmax(0, 1fr))` }}>
      {Array.from({ length: slots }, (_, i) => (
        <li key={i} className="min-h-0 flex items-center gap-3 px-3.5">
          <Skeleton className="w-7 h-7 shrink-0 rounded-lg" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-2.5 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

// A headline figure and its change, over the chart area.
function ChartSkeleton() {
  return (
    <div aria-hidden className="h-full flex flex-col gap-2">
      <div className="flex items-baseline gap-2">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-3 w-14" />
      </div>
      <Skeleton className="flex-1 min-h-0 rounded-lg" />
    </div>
  );
}

// A short centred note filling the tile: nothing to show, or a load error.
export function TileMessage({ children, action, tone = "muted" }: { children: ReactNode; action?: ReactNode; tone?: "muted" | "error" }) {
  return (
    <div className="h-full min-h-28 flex flex-col items-center justify-center gap-3 px-4 py-6 text-center">
      <p className={`text-xs ${tone === "error" ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}`}>{children}</p>
      {action}
    </div>
  );
}
