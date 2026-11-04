import { useState, useEffect, useCallback } from "react";
import { getSyncProfiles, getAllIndexers, getProwlarrCredentials } from "../../api/prowlarr";
import { getQuiCredentials, getQuiConfigurations } from "../../api/qui";
import type { ProwlarrSyncProfile, ProwlarrIndexer, ProwlarrCredentials } from "../../types/prowlarr";
import type { QuiCredentials, QuiConfigurations } from "../../types/qui";
import { ProwlarrConfigDrawer } from "./ProwlarrConfigDrawer";
import { QuiConfigDrawer } from "./QuiConfigDrawer";
import { IntegrationLogo } from "../ui/IntegrationLogo";

export function IntegrationsSettingsPanel() {
    // Prowlarr State
    const [prowlarrLoading, setProwlarrLoading] = useState(true);
    const [prowlarrCredentials, setProwlarrCredentials] = useState<ProwlarrCredentials | null>(null);
    const [prowlarrConnected, setProwlarrConnected] = useState<boolean | null>(null);
    const [profiles, setProfiles] = useState<ProwlarrSyncProfile[]>([]);
    const [indexers, setIndexers] = useState<ProwlarrIndexer[]>([]);
    const [prowlarrErrorMessage, setProwlarrErrorMessage] = useState<string | null>(null);
    const [isProwlarrDrawerOpen, setIsProwlarrDrawerOpen] = useState(false);

    // qui State
    const [quiLoading, setQuiLoading] = useState(true);
    const [quiCredentials, setQuiCredentials] = useState<QuiCredentials | null>(null);
    const [quiConnected, setQuiConnected] = useState<boolean | null>(null);
    const [quiConfigurations, setQuiConfigurations] = useState<QuiConfigurations>({});
    const [quiErrorMessage, setQuiErrorMessage] = useState<string | null>(null);
    const [isQuiDrawerOpen, setIsQuiDrawerOpen] = useState(false);

    const fetchProwlarrState = useCallback(async () => {
        try {
            const creds = await getProwlarrCredentials();
            setProwlarrCredentials(creds);

            if (creds && creds.url) {
                try {
                    const [profs, idxs] = await Promise.all([
                        getSyncProfiles(true),
                        getAllIndexers(),
                    ]);
                    setProfiles(profs);
                    setIndexers(idxs);
                    setProwlarrConnected(true);
                    setProwlarrErrorMessage(null);
                } catch (err: unknown) {
                    setProwlarrConnected(false);
                    const msg = err instanceof Error ? err.message : "Unable to reach Prowlarr instance";
                    setProwlarrErrorMessage(msg);
                }
            } else {
                setProwlarrConnected(false);
                setProfiles([]);
                setIndexers([]);
                setProwlarrErrorMessage(null);
            }
        } catch (err: unknown) {
            setProwlarrConnected(false);
            const msg = err instanceof Error ? err.message : "Failed to load credentials";
            setProwlarrErrorMessage(msg);
        } finally {
            setProwlarrLoading(false);
        }
    }, []);

    const fetchQuiState = useCallback(async () => {
        try {
            const creds = await getQuiCredentials();
            setQuiCredentials(creds);

            if (creds && creds.url) {
                try {
                    const configs = await getQuiConfigurations(true);
                    setQuiConfigurations(configs);
                    setQuiConnected(true);
                    setQuiErrorMessage(null);
                } catch (err: unknown) {
                    setQuiConnected(false);
                    const msg = err instanceof Error ? err.message : "Unable to reach qui instance";
                    setQuiErrorMessage(msg);
                }
            } else {
                setQuiConnected(false);
                setQuiConfigurations({});
                setQuiErrorMessage(null);
            }
        } catch (err: unknown) {
            setQuiConnected(false);
            const msg = err instanceof Error ? err.message : "Failed to load credentials";
            setQuiErrorMessage(msg);
        } finally {
            setQuiLoading(false);
        }
    }, []);

    const handleRefresh = useCallback(() => {
        setProwlarrLoading(true);
        setProwlarrErrorMessage(null);
        setQuiLoading(true);
        setQuiErrorMessage(null);
        fetchProwlarrState();
        fetchQuiState();
    }, [fetchProwlarrState, fetchQuiState]);

    useEffect(() => {
        let isMounted = true;
        (async () => {
            if (!isMounted) return;
            await Promise.all([fetchProwlarrState(), fetchQuiState()]);
        })();
        return () => {
            isMounted = false;
        };
    }, [fetchProwlarrState, fetchQuiState]);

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
                <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={isAnyLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                >
                    <svg className={`w-3.5 h-3.5 ${isAnyLoading ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"}`} fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                    </svg>
                    Refresh Status
                </button>
            </div>

            {/* Prowlarr Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all overflow-hidden">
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
                                <svg
                                    className={`w-4 h-4 transition-transform duration-300 ease-in-out ${
                                        isProwlarrDrawerOpen ? "rotate-180 text-blue-600" : ""
                                    }`}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    strokeWidth="2.5"
                                    stroke="currentColor"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                </svg>
                            </div>
                        </div>
                    </div>

                    {/* Error Notice */}
                    {isProwlarrConfigured && prowlarrErrorMessage && !isProwlarrDrawerOpen && (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between mt-4"
                        >
                            <div>
                                <span className="font-semibold">Connection Notice:</span> {prowlarrErrorMessage}. Check that Prowlarr is running and the API key is valid.
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsProwlarrDrawerOpen(true)}
                                className="text-xs font-bold text-rose-800 dark:text-rose-400 hover:underline ml-3 whitespace-nowrap cursor-pointer"
                            >
                                Edit Credentials
                            </button>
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
                                await fetchProwlarrState();
                                setIsProwlarrDrawerOpen(false);
                            }}
                            onDeleteSuccess={async () => {
                                await fetchProwlarrState();
                                setIsProwlarrDrawerOpen(false);
                            }}
                            onCollapse={() => setIsProwlarrDrawerOpen(false)}
                        />
                    </div>
                </div>
            </div>

            {/* qui Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all overflow-hidden">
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
                                <svg
                                    className={`w-4 h-4 transition-transform duration-300 ease-in-out ${
                                        isQuiDrawerOpen ? "rotate-180 text-blue-600" : ""
                                    }`}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    strokeWidth="2.5"
                                    stroke="currentColor"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                </svg>
                            </div>
                        </div>
                    </div>

                    {/* Error Notice */}
                    {isQuiConfigured && quiErrorMessage && !isQuiDrawerOpen && (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between mt-4"
                        >
                            <div>
                                <span className="font-semibold">Connection Notice:</span> {quiErrorMessage}. Check that qui is running and the API key is valid.
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsQuiDrawerOpen(true)}
                                className="text-xs font-bold text-rose-800 dark:text-rose-400 hover:underline ml-3 whitespace-nowrap cursor-pointer"
                            >
                                Edit Credentials
                            </button>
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
                                await fetchQuiState();
                            }}
                            onDeleteSuccess={async () => {
                                await fetchQuiState();
                                setIsQuiDrawerOpen(false);
                            }}
                            onCollapse={() => setIsQuiDrawerOpen(false)}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
