import type { ReactNode } from "react";

// Placeholder rows while a tile's own data loads.
export function TileSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="p-4 space-y-3" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-skeleton" />
      ))}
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
