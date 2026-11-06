// Look of one option in a RangePills bar, shared with the extra controls pages
// add beside it (e.g. Analytics' "Custom").
export function rangePillClass(active: boolean): string {
  return `px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
    active
      ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
  }`;
}
