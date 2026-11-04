interface DatapointsPaginationProps {
  page: number;
  pageSize: number;
  totalCount: number | null;
  currentCount: number;
  onPageChange: (newPage: number) => void;
  isLoading: boolean;
}

export function DatapointsPagination({
  page,
  pageSize,
  totalCount,
  currentCount,
  onPageChange,
  isLoading,
}: DatapointsPaginationProps) {
  const totalPages =
    totalCount !== null && totalCount > 0
      ? Math.ceil(totalCount / pageSize)
      : null;

  const startRecord = (page - 1) * pageSize + 1;
  const endRecord =
    totalCount !== null
      ? Math.min(page * pageSize, totalCount)
      : (page - 1) * pageSize + currentCount;

  const hasPrevious = page > 1;
  const hasNext =
    totalPages !== null ? page < totalPages : currentCount === pageSize;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      {/* Bottom Left: Page X of Y & Records info */}
      <div className="text-xs text-slate-600 dark:text-slate-400 font-medium">
        <span>
          Page <strong className="text-slate-900 dark:text-slate-100 font-bold">{page}</strong>
          {totalPages !== null ? (
            <> of <strong className="text-slate-900 dark:text-slate-100 font-bold">{totalPages}</strong></>
          ) : null}
        </span>
        {totalCount !== null && totalCount > 0 ? (
          <span className="text-slate-400 dark:text-slate-500 ml-2">
            ({startRecord}–{endRecord} of {totalCount.toLocaleString()} datapoints)
          </span>
        ) : currentCount > 0 ? (
          <span className="text-slate-400 dark:text-slate-500 ml-2">
            ({startRecord}–{endRecord} datapoints)
          </span>
        ) : null}
      </div>

      {/* Navigation Controls: Segmented button group with dividers */}
      <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden divide-x divide-slate-200 dark:divide-slate-800 self-center sm:self-auto">
        {/* Double Arrow Left: First / Front Page */}
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={!hasPrevious || isLoading}
          title="First page"
          aria-label="First page"
          className="h-8 w-8 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2.5"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m18.75 4.5-7.5 7.5 7.5 7.5m-6-15L5.25 12l7.5 7.5"
            />
          </svg>
        </button>

        {/* Single Arrow Left with "Prev" Text */}
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={!hasPrevious || isLoading}
          title="Previous page"
          aria-label="Previous page"
          className="h-8 px-3 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2.5"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15.75 19.5 8.25 12l7.5-7.5"
            />
          </svg>
          <span>Prev</span>
        </button>

        {/* Single Arrow Right with "Next" Text */}
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={!hasNext || isLoading}
          title="Next page"
          aria-label="Next page"
          className="h-8 px-3 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <span>Next</span>
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2.5"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m8.25 4.5 7.5 7.5-7.5 7.5"
            />
          </svg>
        </button>

        {/* Double Arrow Right: Last / End Page */}
        <button
          type="button"
          onClick={() => totalPages !== null && onPageChange(totalPages)}
          disabled={!hasNext || totalPages === null || page >= totalPages || isLoading}
          title="Last page"
          aria-label="Last page"
          className="h-8 w-8 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2.5"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m5.25 4.5 7.5 7.5-7.5 7.5m6-15 7.5 7.5-7.5 7.5"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
