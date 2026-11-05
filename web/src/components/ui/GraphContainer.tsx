import React from "react"
import { SectionCard } from "./SectionCard"
import { Button } from "./Button";
import { RefreshIcon } from "./icons";

const CHART_ICON = (
    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
)

export interface GraphContainerProps {
    title: string
    subtitle?: string
    headerActions?: React.ReactNode
    subHeader?: React.ReactNode
    isLoading?: boolean
    isEmpty?: boolean
    emptyMessage?: string
    error?: Error | null
    onRetry?: () => void
    children: React.ReactNode
    className?: string
}

export function GraphContainer({
    title,
    subtitle,
    headerActions,
    subHeader,
    isLoading = false,
    isEmpty = false,
    emptyMessage = "No historical data recorded for this time period.",
    error,
    onRetry,
    children,
    className = "",
}: GraphContainerProps) {
    return (
        <SectionCard
            title={title}
            subtitle={subtitle}
            icon={CHART_ICON}
            actions={headerActions}
            className={className}
        >
            {/* Optional Sub-toolbar / Metric Filters Bar */}
            {subHeader && (
                <div>
                    {subHeader}
                </div>
            )}

            {/* Content Body */}
            <div className="relative min-h-[300px] flex flex-col justify-center">
                {/* Error State */}
                {error && (
                    <div className="p-6 text-center space-y-3 bg-rose-50/50 dark:bg-rose-950/30 rounded-xl border border-rose-100 dark:border-rose-900/50">
                        <p className="text-sm font-medium text-rose-700 dark:text-rose-400">
                            Failed to load chart data: {error.message || "Unknown error"}
                        </p>
                        {onRetry && (
                            <Button
                                size="sm"
                                icon={<RefreshIcon />}
                                onClick={onRetry}
                            >
                                Retry
                            </Button>
                        )}
                    </div>
                )}

                {/* Loading Skeleton */}
                {!error && isLoading && isEmpty && (
                    <div className="w-full h-[320px] rounded-xl bg-slate-50 dark:bg-slate-950/50 flex flex-col items-center justify-center animate-pulse gap-3 border border-dashed border-slate-200 dark:border-slate-800">
                        <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 dark:border-t-blue-500 animate-spin" />
                        <span className="text-xs font-medium text-slate-400">Loading graph metrics...</span>
                    </div>
                )}

                {/* Empty State */}
                {!error && !isLoading && isEmpty && (
                    <div className="w-full h-[300px] rounded-xl bg-slate-50/50 dark:bg-slate-950/40 flex flex-col items-center justify-center text-center p-6 border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                        <svg className="w-6 h-6 text-slate-300 dark:text-slate-600" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
                        </svg>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 max-w-sm">
                            {emptyMessage}
                        </p>
                    </div>
                )}

                {/* Render Chart Children */}
                {!error && (!isEmpty || !isLoading) && (
                    <div className={`transition-opacity duration-200 ${isLoading ? "opacity-40 pointer-events-none" : "opacity-100"}`}>
                        {children}
                    </div>
                )}
            </div>
        </SectionCard>
    )
}
