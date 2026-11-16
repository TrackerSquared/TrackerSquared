import type { SourceStatus } from "../../types/tracker";

const STATUS_STYLES: Record<SourceStatus, { label: string; className: string; title: string }> = {
  ok: {
    label: "OK",
    className: "bg-success-soft text-success-strong ring-success-line",
    title: "Data arrived within the expected time",
  },
  new: {
    label: "Waiting",
    className: "bg-muted text-fg-secondary ring-line-strong",
    title: "Enabled, but no data has arrived yet",
  },
  stale: {
    label: "Stale",
    className: "bg-warning-soft text-warning-strong ring-warning-line",
    title: "No data for longer than expected",
  },
  error: {
    label: "Error",
    className: "bg-danger-soft text-danger-strong ring-danger-line",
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
