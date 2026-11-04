export function TrackersSkeleton() {
  return (
    <div className="space-y-6">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-44 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse" />
          <div className="h-4 w-72 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-9 w-28 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
          <div className="h-9 w-28 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
          <div className="h-9 w-32 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
        </div>
      </div>

      {/* KPI Chips Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-16 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs animate-pulse space-y-1.5"
          >
            <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800/60 rounded" />
          </div>
        ))}
      </div>

      {/* Toolbar Skeleton */}
      <div className="h-14 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs animate-pulse" />

      {/* Table Skeleton */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="h-12 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800" />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 px-6 flex items-center justify-between animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-5 h-5 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
                <div className="space-y-1">
                  <div className="h-4 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              </div>
              <div className="h-6 w-16 bg-slate-100 dark:bg-slate-800/60 rounded-full" />
              <div className="h-6 w-14 bg-slate-100 dark:bg-slate-800/60 rounded-md" />
              <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800/60 rounded" />
              <div className="h-4 w-24 bg-slate-100 dark:bg-slate-800/60 rounded" />
              <div className="h-6 w-20 bg-slate-100 dark:bg-slate-800/60 rounded-full" />
              <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800/60 rounded" />
              <div className="flex gap-2">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800/60" />
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800/60" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
