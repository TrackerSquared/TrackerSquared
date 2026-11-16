// Shared Recharts styling, so every chart's axes and grid look the same. The
// colours are CSS variables from the theme, so charts follow a theme change
// without re-rendering.

// Neutral chart ink: axis labels, zero lines, a comparison series.
export const CHART_AXIS_COLOR = "var(--chart-axis)";

export const AXIS_PROPS = {
    stroke: CHART_AXIS_COLOR,
    fontSize: 11,
    tickLine: false,
    axisLine: false,
} as const;

export const GRID_PROPS = {
    strokeDasharray: "3 3",
    stroke: "var(--chart-grid)",
    vertical: false,
} as const;
