// Look of one option in a RangePills bar, shared with the extra controls pages
// add beside it (e.g. Analytics' "Custom").
export function rangePillClass(active: boolean): string {
  return `px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
    active
      ? "bg-raised text-accent-fg shadow-xs ring-1 ring-fg/10"
      : "text-fg-muted hover:text-fg hover:bg-track/50"
  }`;
}
