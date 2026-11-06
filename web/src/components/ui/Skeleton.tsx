// A placeholder for one piece of content that hasn't loaded yet. Size it like
// what it stands in for (e.g. "h-7 w-20" for a text-xl figure) and put it in
// the real layout, so nothing moves when the content arrives.
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block rounded bg-slate-200 dark:bg-slate-800 animate-skeleton ${className}`} />;
}
