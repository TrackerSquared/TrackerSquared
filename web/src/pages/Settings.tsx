import { useUrlState } from "../hooks/useUrlState";
import { BackLink } from "../components/common/BackLink";
import { oneOfParam } from "../utils/viewState";
import { GeneralSettingsPanel } from "../components/settings/GeneralSettingsPanel";
import { DefinitionsSettingsPanel } from "../components/settings/DefinitionsSettingsPanel";
import { UserscriptsSettingsPanel } from "../components/settings/UserscriptsSettingsPanel";
import { IntegrationsSettingsPanel } from "../components/settings/IntegrationsSettingsPanel";
import { NotificationsSettingsPanel } from "../components/settings/NotificationsSettingsPanel";
import { JobsSettingsPanel } from "../components/settings/JobsSettingsPanel";
import { LogsSettingsPanel } from "../components/settings/LogsSettingsPanel";
import { AboutSettingsPanel } from "../components/settings/AboutSettingsPanel";

type SettingsTab = "general" | "definitions" | "userscripts" | "integrations" | "notifications" | "jobs" | "logs" | "about";

const TAB_PARAM = oneOfParam<SettingsTab>(["general", "definitions", "userscripts", "integrations", "notifications", "jobs", "logs", "about"]);
const PANEL_PARAMS = ["def", "filter", "q"];

interface TabItem {
    id: SettingsTab;
    label: string;
    description: string;
    icon: (active: boolean) => React.ReactNode;
}

const TABS: TabItem[] = [
    {
        id: "general",
        label: "General",
        description: "Display, units & layout",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
            </svg>
        ),
    },
    {
        id: "definitions",
        label: "Tracker Definitions",
        description: "Scrapers & field mappings",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
            </svg>
        ),
    },
    {
        id: "userscripts",
        label: "Userscripts",
        description: "Browser scrapers & status",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.25 9.75 16.5 12l-2.25 2.25m-4.5 0L7.5 12l2.25-2.25M6 20.25h12A2.25 2.25 0 0 0 20.25 18V6A2.25 2.25 0 0 0 18 3.75H6A2.25 2.25 0 0 0 3.75 6v12A2.25 2.25 0 0 0 6 20.25Z" />
            </svg>
        ),
    },
    {
        id: "integrations",
        label: "Integrations",
        description: "Prowlarr & indexer sync",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
            </svg>
        ),
    },
    {
        id: "notifications",
        label: "Notifications",
        description: "Webhooks & alerts",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
            </svg>
        ),
    },
    {
        id: "jobs",
        label: "Jobs & Scheduler",
        description: "Background sync schedule",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
        ),
    },
    {
        id: "logs",
        label: "System Logs",
        description: "Diagnostics & server events",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
            </svg>
        ),
    },
    {
        id: "about",
        label: "About & System",
        description: "Versions & security key",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
            </svg>
        ),
    },
];

export function Settings() {
    const [activeTab, setActiveTab] = useUrlState("tab", TAB_PARAM, "general", { history: "push" });

    // Each panel's own params (the open definition, the userscript filter)
    // don't carry over to another tab.
    const setTab = (tab: SettingsTab) => {
        if (tab !== activeTab) setActiveTab(tab, { clear: PANEL_PARAMS });
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {/* Header */}
            <div className="mb-8 space-y-6">
                {/* Only after an in-app link here, not from the navbar */}
                <BackLink />
                <div>
                    <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">Settings</h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Manage tracker scrapers, external service integrations, background schedules, and system preferences.
                    </p>
                </div>
            </div>

            {/* Mobile Tab Navigation */}
            <div className="block lg:hidden mb-6 -mx-4 px-4 overflow-x-auto no-scrollbar">
                <div className="flex gap-2 min-w-max pb-2">
                    {TABS.map((tab) => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setTab(tab.id)}
                                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-blue-600 text-white shadow-xs"
                                        : "bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
                                }`}
                            >
                                {tab.icon(isActive)}
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Desktop Two-Column Layout */}
            <div className="flex flex-col lg:flex-row gap-8 items-start">
                {/* Left Sidebar */}
                <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-2 shadow-xs space-y-1">
                    {TABS.map((tab) => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setTab(tab.id)}
                                className={`w-full flex items-start gap-3 p-3 rounded-xl text-left transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 font-semibold border-l-4 border-blue-600"
                                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 border-l-4 border-transparent"
                                }`}
                            >
                                <span className={`mt-0.5 ${isActive ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`}>
                                    {tab.icon(isActive)}
                                </span>
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-bold leading-tight">{tab.label}</div>
                                    <div className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">{tab.description}</div>
                                </div>
                            </button>
                        );
                    })}
                </aside>

                {/* Right Panel Content */}
                <main className="flex-1 min-w-0 w-full">
                    {activeTab === "general" && <GeneralSettingsPanel />}
                    {activeTab === "definitions" && <DefinitionsSettingsPanel />}
                    {activeTab === "userscripts" && <UserscriptsSettingsPanel />}
                    {activeTab === "integrations" && <IntegrationsSettingsPanel />}
                    {activeTab === "notifications" && <NotificationsSettingsPanel />}
                    {activeTab === "jobs" && <JobsSettingsPanel />}
                    {activeTab === "logs" && <LogsSettingsPanel />}
                    {activeTab === "about" && <AboutSettingsPanel />}
                </main>
            </div>
        </div>
    );
}

export default Settings;
