// Shared Recharts styling, so every chart's axes and grid look the same.

export const AXIS_PROPS = {
    stroke: "#94a3b8",
    fontSize: 11,
    tickLine: false,
    axisLine: false,
} as const;

export const GRID_PROPS = {
    strokeDasharray: "3 3",
    stroke: "currentColor",
    className: "text-slate-100 dark:text-slate-800/70",
    vertical: false,
} as const;
