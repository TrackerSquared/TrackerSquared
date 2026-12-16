import { useEffect, useState } from "react";

type MetricIcons = Record<string, string>;

// Loaded once per page, as its own chunk, the first time anything needs an icon.
let loaded: MetricIcons | null = null;
let loading: Promise<MetricIcons> | null = null;

function loadMetricIcons(): Promise<MetricIcons> {
  loading ??= import("../utils/metricIcons").then((m) => (loaded = m.METRIC_ICONS));
  return loading;
}

// Every custom metric icon's SVG markup by name, or null until they've loaded.
export function useMetricIcons(): MetricIcons | null {
  const [icons, setIcons] = useState(loaded);
  useEffect(() => {
    if (icons) return;
    let cancelled = false;
    loadMetricIcons().then((all) => {
      if (!cancelled) setIcons(all);
    });
    return () => {
      cancelled = true;
    };
  }, [icons]);
  return icons;
}
