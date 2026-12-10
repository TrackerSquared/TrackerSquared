import type { AnalyticsTab } from "../../types/analytics";
import { Tabs, type TabItem } from "../common/Tabs";

interface AnalyticsTabsProps {
    activeTab: AnalyticsTab;
    onTabChange: (tab: AnalyticsTab) => void;
}

export function AnalyticsTabs({ activeTab, onTabChange }: AnalyticsTabsProps) {
    const tabs: TabItem<AnalyticsTab>[] = [
        {
            id: "portfolio",
            label: "Portfolio",
            title: "Each tracker's share of upload, storage and more",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 107.5 7.5h-7.5V6z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0013.5 3v7.5z" />
                </svg>
            ),
        },
        {
            id: "comparative",
            label: "Leaderboard",
            title: "Trackers side by side, and head-to-head",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v11.25c0 .414-.336.75-.75.75H4.5a.75.75 0 01-.75-.75V6zM13.5 10.5a2.25 2.25 0 012.25-2.25h2.25a2.25 2.25 0 012.25 2.25V17.25c0 .414-.336.75-.75.75H14.25a.75.75 0 01-.75-.75V10.5z" />
                </svg>
            ),
        },
        {
            id: "efficiency",
            label: "Seeding Efficiency",
            title: "Upload and bonus earned per unit seeded",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
            ),
        },
        {
            id: "defense",
            label: "Ratio",
            title: "Ratio against each tracker's requirement",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
            ),
        },
        {
            id: "trends",
            label: "Trends",
            title: "How each metric changes over time",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
                </svg>
            ),
        },
        {
            id: "freeleech",
            label: "Freeleech",
            title: "How often each tracker runs freeleech, and when",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                </svg>
            ),
        },
        {
            id: "timeline",
            label: "Timeline",
            title: "Promotions, milestones and join dates",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
                </svg>
            ),
        },
    ];

    return <Tabs tabs={tabs} value={activeTab} onChange={onTabChange} aria-label="Analytics tabs" />;
}
