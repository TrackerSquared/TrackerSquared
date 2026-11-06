import { useId } from "react";
import { ResponsiveContainer, AreaChart, Area, YAxis } from "recharts";

interface SparklineProps {
    // Points in time order; null values are bridged, not dropped to zero.
    data: { t: number; v: number | null }[];
    color: string;
    height?: number;
}

// A tiny filled line with no axes, for a trend at a glance inside a card.
export function Sparkline({ data, color, height = 40 }: SparklineProps) {
    const id = useId().replace(/:/g, "");
    return (
        <div style={{ height }} className="w-full">
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
                    <defs>
                        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
                            <stop offset="100%" stopColor={color} stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <YAxis hide domain={["dataMin", "dataMax"]} />
                    <Area
                        type="linear"
                        dataKey="v"
                        stroke={color}
                        strokeWidth={1.75}
                        fill={`url(#spark-${id})`}
                        connectNulls
                        dot={false}
                        isAnimationActive={false}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}
