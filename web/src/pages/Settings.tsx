import { useUrlState } from "../hooks/useUrlState";
import { oneOfParam } from "../utils/viewState";
import { AccountSettingsPanel } from "../components/settings/AccountSettingsPanel";
import { GeneralSettingsPanel } from "../components/settings/GeneralSettingsPanel";
import { DefinitionsSettingsPanel } from "../components/settings/DefinitionsSettingsPanel";
import { UserscriptsSettingsPanel } from "../components/settings/UserscriptsSettingsPanel";
import { IntegrationsSettingsPanel } from "../components/settings/IntegrationsSettingsPanel";
import { NotificationsSettingsPanel } from "../components/settings/NotificationsSettingsPanel";
import { JobsSettingsPanel } from "../components/settings/JobsSettingsPanel";
import { AboutSettingsPanel } from "../components/settings/AboutSettingsPanel";
import { ClockIcon, LinkIcon } from "../components/ui/icons";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";
import { NoticeDot } from "../components/ui/NoticeDot";
import { useUpdateNotice } from "../hooks/useUpdateNotice";

type SettingsTab = "general" | "definitions" | "userscripts" | "integrations" | "notifications" | "jobs" | "account" | "about";

const TAB_PARAM = oneOfParam<SettingsTab>(["general", "definitions", "userscripts", "integrations", "notifications", "jobs", "account", "about"]);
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
        description: "Display and data freshness",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
            </svg>
        ),
    },
    {
        id: "definitions",
        label: "Tracker Definitions",
        description: "How each tracker is read",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
            </svg>
        ),
    },
    {
        id: "userscripts",
        label: "Userscripts",
        description: "Install and set up scripts",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.25 9.75 16.5 12l-2.25 2.25m-4.5 0L7.5 12l2.25-2.25M6 20.25h12A2.25 2.25 0 0 0 20.25 18V6A2.25 2.25 0 0 0 18 3.75H6A2.25 2.25 0 0 0 3.75 6v12A2.25 2.25 0 0 0 6 20.25Z" />
            </svg>
        ),
    },
    {
        id: "integrations",
        label: "Integrations",
        description: "Prowlarr and qui",
        icon: () => (
            <LinkIcon className="w-4 h-4" />
        ),
    },
    {
        id: "notifications",
        label: "Notifications",
        description: "Where alerts are sent",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
            </svg>
        ),
    },
    {
        id: "jobs",
        label: "Jobs",
        description: "What runs and when",
        icon: () => (
            <ClockIcon className="w-4 h-4" />
        ),
    },
    {
        id: "account",
        label: "Account",
        description: "Sign-in and API keys",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
        ),
    },
    {
        id: "about",
        label: "About",
        description: "Version and updates",
        icon: () => (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
            </svg>
        ),
    },
];

export function Settings() {
    const [activeTab, setActiveTab] = useUrlState("tab", TAB_PARAM, "general", { history: "push" });
    const { pending: updatePending } = useUpdateNotice();
    // Tabs with something new to look at.
    const hasNotice = (tab: SettingsTab) => tab === "about" && updatePending;

    // Each panel's own params (the open definition, the userscript filter)
    // don't carry over to another tab.
    const setTab = (tab: SettingsTab) => {
        if (tab !== activeTab) setActiveTab(tab, { clear: PANEL_PARAMS });
    };

    return (
        <PageShell>
            <PageHeader
                back
                title="Settings"
                subtitle="Preferences, tracker definitions, integrations, background jobs and your account."
            />

            {/* Mobile Tab Navigation */}
            <div className="block lg:hidden -mx-4 px-4 overflow-x-auto no-scrollbar">
                <div className="flex gap-2 min-w-max pb-2">
                    {TABS.map((tab) => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setTab(tab.id)}
                                aria-label={hasNotice(tab.id) ? `${tab.label} (update available)` : undefined}
                                className={`relative flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-accent text-on-solid shadow-xs"
                                        : "bg-raised text-fg-muted hover:bg-muted border border-line-strong"
                                }`}
                            >
                                {tab.icon(isActive)}
                                <span>{tab.label}</span>
                                {hasNotice(tab.id) && <NoticeDot className="absolute -top-0.5 -right-0.5" />}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Desktop Two-Column Layout */}
            <div className="flex flex-col lg:flex-row gap-8 items-start">
                {/* Left Sidebar */}
                <Card as="aside" className="hidden lg:block w-64 shrink-0 p-2 space-y-1">
                    {TABS.map((tab) => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setTab(tab.id)}
                                aria-label={hasNotice(tab.id) ? `${tab.label} (update available)` : undefined}
                                className={`w-full flex items-start gap-3 p-3 rounded-xl text-left transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-accent-soft/80 text-accent-strong font-semibold border-l-4 border-accent"
                                        : "text-fg-muted hover:bg-muted hover:text-fg border-l-4 border-transparent"
                                }`}
                            >
                                <span className={`mt-0.5 ${isActive ? "text-accent-fg" : "text-fg-subtle"}`}>
                                    {tab.icon(isActive)}
                                </span>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs font-bold leading-tight">
                                        {tab.label}
                                        {hasNotice(tab.id) && <NoticeDot className="ring-0" />}
                                    </div>
                                    <div className="text-2xs text-fg-subtle leading-tight mt-0.5">{tab.description}</div>
                                </div>
                            </button>
                        );
                    })}
                </Card>

                {/* Right Panel Content */}
                <div className="flex-1 min-w-0 w-full">
                    {activeTab === "general" && <GeneralSettingsPanel />}
                    {activeTab === "definitions" && <DefinitionsSettingsPanel />}
                    {activeTab === "userscripts" && <UserscriptsSettingsPanel />}
                    {activeTab === "integrations" && <IntegrationsSettingsPanel />}
                    {activeTab === "notifications" && <NotificationsSettingsPanel />}
                    {activeTab === "jobs" && <JobsSettingsPanel />}
                    {activeTab === "account" && <AccountSettingsPanel />}
                    {activeTab === "about" && <AboutSettingsPanel />}
                </div>
            </div>
        </PageShell>
    );
}

export default Settings;
