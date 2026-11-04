import type { SourceStatus } from "../../types/tracker";

const STATUS_STYLES: Record<SourceStatus, { label: string; className: string; title: string }> = {
  ok: {
    label: "OK",
    className: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-emerald-600/20 dark:ring-emerald-500/30",
    title: "Data arrived within the expected time",
  },
  new: {
    label: "Waiting",
    className: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-500/20 dark:ring-slate-600/50",
    title: "Enabled, but no data has arrived yet",
  },
  stale: {
    label: "Stale",
    className: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-amber-600/20 dark:ring-amber-500/30",
    title: "No data for longer than expected",
  },
  error: {
    label: "Error",
    className: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-rose-600/20 dark:ring-rose-500/30",
    title: "The last attempt failed",
  },
};

// The server-computed status of one source. The UI only displays it.
export function SourceStatusBadge({ status }: { status: SourceStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ring-1 ${style.className}`}
      title={style.title}
    >
      {style.label}
    </span>
  );
}
