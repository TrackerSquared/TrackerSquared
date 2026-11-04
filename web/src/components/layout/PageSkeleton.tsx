export function PageSkeleton() {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-pulse space-y-6">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded-lg w-48" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800/60 rounded-md w-72" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded-lg w-24" />
          <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-32" />
        </div>
      </div>

      {/* Cards Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3"
          >
            <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-24" />
            <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded w-36" />
            <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-28" />
          </div>
        ))}
      </div>

      {/* Main Content Area Skeleton */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xs space-y-4">
        <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-40" />
        <div className="space-y-2.5 pt-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 bg-slate-50 dark:bg-slate-800/50 rounded-xl w-full border border-slate-100 dark:border-slate-800" />
          ))}
        </div>
      </div>
    </main>
  );
}
