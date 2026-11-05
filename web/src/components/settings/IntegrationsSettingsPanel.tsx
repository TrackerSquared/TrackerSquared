import { useState } from "react";
import { useQuery } from "../../hooks/useQuery";
import { getSyncProfiles, getAllIndexers, getProwlarrCredentials } from "../../api/prowlarr";
import { getQuiCredentials, getQuiConfigurations } from "../../api/qui";
import type { ProwlarrSyncProfile, ProwlarrIndexer, ProwlarrCredentials } from "../../types/prowlarr";
import type { QuiCredentials, QuiConfigurations } from "../../types/qui";
import { ProwlarrConfigDrawer } from "./ProwlarrConfigDrawer";
import { QuiConfigDrawer } from "./QuiConfigDrawer";
import { IntegrationLogo } from "../ui/IntegrationLogo";
import { RefreshButton } from "../common/RefreshButton";
import { ChevronDownIcon } from "../ui/icons";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

// Each integration's saved credentials and whether the instance answers.
// An unreachable instance is a status to show, not a failed load.
interface ProwlarrStatus {
    credentials: ProwlarrCredentials | null;
    connected: boolean;
    profiles: ProwlarrSyncProfile[];
    indexers: ProwlarrIndexer[];
    errorMessage: string | null;
}

interface QuiStatus {
    credentials: QuiCredentials | null;
    connected: boolean;
    configurations: QuiConfigurations;
    errorMessage: string | null;
}

async function loadProwlarrStatus(): Promise<ProwlarrStatus> {
    const credentials = await getProwlarrCredentials();
    if (!credentials?.url) {
        return { credentials, connected: false, profiles: [], indexers: [], errorMessage: null };
    }
    try {
        const [profiles, indexers] = await Promise.all([getSyncProfiles(true), getAllIndexers()]);
        return { credentials, connected: true, profiles, indexers, errorMessage: null };
    } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : "Unable to reach Prowlarr instance";
        return { credentials, connected: false, profiles: [], indexers: [], errorMessage };
    }
}

async function loadQuiStatus(): Promise<QuiStatus> {
    const credentials = await getQuiCredentials();
    if (!credentials?.url) {
        return { credentials, connected: false, configurations: {}, errorMessage: null };
    }
    try {
        const configurations = await getQuiConfigurations(true);
        return { credentials, connected: true, configurations, errorMessage: null };
    } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : "Unable to reach qui instance";
        return { credentials, connected: false, configurations: {}, errorMessage };
    }
}

export function IntegrationsSettingsPanel() {
    const prowlarrQuery = useQuery<ProwlarrStatus>("prowlarr:status", loadProwlarrStatus, { staleTimeMs: 30_000 });
    const quiQuery = useQuery<QuiStatus>("qui:status", loadQuiStatus, { staleTimeMs: 30_000 });
    const [isProwlarrDrawerOpen, setIsProwlarrDrawerOpen] = useState(false);
    const [isQuiDrawerOpen, setIsQuiDrawerOpen] = useState(false);

    const prowlarrLoading = prowlarrQuery.isLoading || prowlarrQuery.isUpdating;
    const prowlarrCredentials = prowlarrQuery.data?.credentials ?? null;
    // null while unknown, so the badge doesn't claim either way.
    const prowlarrConnected = prowlarrQuery.data?.connected ?? (prowlarrQuery.error ? false : null);
    const profiles = prowlarrQuery.data?.profiles ?? [];
    const indexers = prowlarrQuery.data?.indexers ?? [];
    const prowlarrErrorMessage = prowlarrQuery.error?.message ?? prowlarrQuery.data?.errorMessage ?? null;

    const quiLoading = quiQuery.isLoading || quiQuery.isUpdating;
    const quiCredentials = quiQuery.data?.credentials ?? null;
    const quiConnected = quiQuery.data?.connected ?? (quiQuery.error ? false : null);
    const quiConfigurations = quiQuery.data?.configurations ?? {};
    const quiErrorMessage = quiQuery.error?.message ?? quiQuery.data?.errorMessage ?? null;

    const handleRefresh = () => {
        prowlarrQuery.refetch(true);
        quiQuery.refetch(true);
    };

    const isProwlarrConfigured = Boolean(prowlarrCredentials && prowlarrCredentials.url);
    const isQuiConfigured = Boolean(quiCredentials && quiCredentials.url);
    const isAnyLoading = prowlarrLoading || quiLoading;

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Integrations</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Manage external indexer and torrent client synchronization integrations.</p>
                </div>
                <RefreshButton onClick={handleRefresh} busy={isAnyLoading} what="integration status" />
            </div>

            {/* Prowlarr Card */}
            <Card className="hover:border-slate-300 dark:hover:border-slate-700 transition-all overflow-hidden">
                {/* Card Top Banner / Toggle Trigger */}
                <div
                    onClick={() => setIsProwlarrDrawerOpen((prev) => !prev)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setIsProwlarrDrawerOpen((prev) => !prev);
                        }
                    }}
                    className="p-6 cursor-pointer select-none transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/50 group"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <IntegrationLogo name="prowlarr" size="md" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Prowlarr</h3>
                                    {prowlarrLoading ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                            Checking...
                                        </span>
                                    ) : !isProwlarrConfigured ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                            Not Configured
                                        </span>
                                    ) : prowlarrConnected ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                            Connected
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                            Unreachable
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    {prowlarrCredentials?.url ? (
                                        <span className="font-mono text-slate-600 dark:text-slate-300">{prowlarrCredentials.url}</span>
                                    ) : (
                                        "Automates tracker indexer sync and active status management."
                                    )}
                                </p>
                            </div>
                        </div>

                        {/* Card Header Actions */}
                        <div className="flex items-center gap-2.5 self-start sm:self-auto">
                            {prowlarrConnected && prowlarrCredentials?.url && (
                                <a
                                    href={prowlarrCredentials.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shadow-2xs cursor-pointer"
                                >
                                    <span>Open Prowlarr</span>
                                    <span>↗</span>
                                </a>
                            )}

                            <div
                                className={`p-1.5 rounded-xl text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:bg-slate-100 dark:group-hover:bg-slate-800 transition-all duration-200 ${
                                    isProwlarrDrawerOpen ? "text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800" : ""
                                }`}
                                aria-hidden="true"
                            >
                                <ChevronDownIcon className={`w-4 h-4 transition-transform duration-300 ease-in-out ${
                                        isProwlarrDrawerOpen ? "rotate-180 text-blue-600" : ""
                                    }`} strokeWidth={2.5} />
                            </div>
                        </div>
                    </div>

                    {/* Error Notice */}
                    {isProwlarrConfigured && prowlarrErrorMessage && !isProwlarrDrawerOpen && (
                        <div onClick={(e) => e.stopPropagation()} className="mt-4">
                            <Alert
                                tone="error"
                                title="Connection notice"
                                action={
                                    <Button size="sm" onClick={() => setIsProwlarrDrawerOpen(true)}>
                                        Edit Credentials
                                    </Button>
                                }
                            >
                                {prowlarrErrorMessage}. Check that Prowlarr is running and the API key is valid.
                            </Alert>
                        </div>
                    )}
                </div>

                {/* Animated Expandable Drawer */}
                <div
                    className={`grid transition-all duration-300 ease-in-out ${
                        isProwlarrDrawerOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                >
                    <div className="min-h-0 overflow-hidden">
                        <ProwlarrConfigDrawer
                            currentUrl={prowlarrCredentials?.url || ""}
                            hasExistingCredentials={isProwlarrConfigured}
                            connected={prowlarrConnected}
                            profiles={profiles}
                            indexerCount={indexers.length}
                            onSaveSuccess={async () => {
                                await prowlarrQuery.refetch(true);
                                setIsProwlarrDrawerOpen(false);
                            }}
                            onDeleteSuccess={async () => {
                                await prowlarrQuery.refetch(true);
                                setIsProwlarrDrawerOpen(false);
                            }}
                            onCollapse={() => setIsProwlarrDrawerOpen(false)}
                        />
                    </div>
                </div>
            </Card>

            {/* qui Card */}
            <Card className="hover:border-slate-300 dark:hover:border-slate-700 transition-all overflow-hidden">
                {/* Card Top Banner / Toggle Trigger */}
                <div
                    onClick={() => setIsQuiDrawerOpen((prev) => !prev)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setIsQuiDrawerOpen((prev) => !prev);
                        }
                    }}
                    className="p-6 cursor-pointer select-none transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/50 group"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <IntegrationLogo name="qui" size="md" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">qui</h3>
                                    {quiLoading ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                            Checking...
                                        </span>
                                    ) : !isQuiConfigured ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                            Not Configured
                                        </span>
                                    ) : quiConnected ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                            Connected
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                            Unreachable
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    {quiCredentials?.url ? (
                                        <span className="font-mono text-slate-600 dark:text-slate-300">{quiCredentials.url}</span>
                                    ) : (
                                        "Aggregates torrent stats (seed size, counts, traffic) directly from qBittorrent."
                                    )}
                                </p>
                            </div>
                        </div>

                        {/* Card Header Actions */}
                        <div className="flex items-center gap-2.5 self-start sm:self-auto">
                            {quiConnected && quiCredentials?.url && (
                                <a
                                    href={quiCredentials.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shadow-2xs cursor-pointer"
                                >
                                    <span>Open qui</span>
                                    <span>↗</span>
                                </a>
                            )}

                            <div
                                className={`p-1.5 rounded-xl text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:bg-slate-100 dark:group-hover:bg-slate-800 transition-all duration-200 ${
                                    isQuiDrawerOpen ? "text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800" : ""
                                }`}
                                aria-hidden="true"
                            >
                                <ChevronDownIcon className={`w-4 h-4 transition-transform duration-300 ease-in-out ${
                                        isQuiDrawerOpen ? "rotate-180 text-blue-600" : ""
                                    }`} strokeWidth={2.5} />
                            </div>
                        </div>
                    </div>

                    {/* Error Notice */}
                    {isQuiConfigured && quiErrorMessage && !isQuiDrawerOpen && (
                        <div onClick={(e) => e.stopPropagation()} className="mt-4">
                            <Alert
                                tone="error"
                                title="Connection notice"
                                action={
                                    <Button size="sm" onClick={() => setIsQuiDrawerOpen(true)}>
                                        Edit Credentials
                                    </Button>
                                }
                            >
                                {quiErrorMessage}. Check that qui is running and the API key is valid.
                            </Alert>
                        </div>
                    )}
                </div>

                {/* Animated Expandable Drawer */}
                <div
                    className={`grid transition-all duration-300 ease-in-out ${
                        isQuiDrawerOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                >
                    <div className="min-h-0 overflow-hidden">
                        <QuiConfigDrawer
                            currentUrl={quiCredentials?.url || ""}
                            hasExistingCredentials={isQuiConfigured}
                            connected={quiConnected}
                            configurationsCount={Object.keys(quiConfigurations).length}
                            configurations={quiConfigurations}
                            onSaveSuccess={async () => {
                                await quiQuery.refetch(true);
                            }}
                            onDeleteSuccess={async () => {
                                await quiQuery.refetch(true);
                                setIsQuiDrawerOpen(false);
                            }}
                            onCollapse={() => setIsQuiDrawerOpen(false)}
                        />
                    </div>
                </div>
            </Card>
        </div>
    );
}
