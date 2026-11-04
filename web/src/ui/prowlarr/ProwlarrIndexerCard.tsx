import { useState, useRef, useEffect } from "react"
import type { ProwlarrIndexer, ProwlarrSyncProfile } from "../../types/prowlarr"
import { CustomSelect } from "../../components/common/CustomSelect"

interface ProwlarrIndexerCardProps {
    indexer: ProwlarrIndexer
    syncProfile?: ProwlarrSyncProfile
    availableSyncProfiles: ProwlarrSyncProfile[]
    runningActionId: string | null
    onToggleActive: (indexerId: number, currentEnable: boolean) => Promise<{ success: boolean; message?: string }>
    onChangeSyncProfile: (indexerId: number, newProfileId: number) => Promise<{ success: boolean; message?: string }>
    onUnlink: (indexerId: number) => Promise<{ success: boolean; message?: string }>
}

export function ProwlarrIndexerCard({
    indexer,
    syncProfile,
    availableSyncProfiles,
    runningActionId,
    onToggleActive,
    onChangeSyncProfile,
    onUnlink,
}: ProwlarrIndexerCardProps) {
    const [isConfirmingUnlink, setIsConfirmingUnlink] = useState(false)
    const unlinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        return () => {
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        }
    }, [])

    const isToggleRunning = runningActionId === `toggle-${indexer.id}`
    const isProfileRunning = runningActionId === `profile-${indexer.id}`
    const isUnlinkRunning = runningActionId === `unlink-${indexer.id}`
    const isAnyActionRunning = runningActionId !== null

    const primaryUrl = indexer.indexerUrls && indexer.indexerUrls.length > 0 ? indexer.indexerUrls[0] : null

    const handleProfileChange = async (value: string) => {
        const newId = parseInt(value, 10)
        if (!Number.isNaN(newId) && newId !== indexer.appProfileId) {
            await onChangeSyncProfile(indexer.id, newId)
        }
    }

    const handleUnlinkClick = async () => {
        if (!isConfirmingUnlink) {
            setIsConfirmingUnlink(true)
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
            unlinkTimerRef.current = setTimeout(() => setIsConfirmingUnlink(false), 4000)
            return
        }
        if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        setIsConfirmingUnlink(false)
        await onUnlink(indexer.id)
    }

    const displayName = indexer.name || `Indexer #${indexer.id}`

    return (
        <div
            className={`w-full rounded-2xl p-4 sm:p-5 border transition-all shadow-2xs hover:shadow-xs ${
                indexer.enable
                    ? "bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    : "bg-slate-50/70 dark:bg-slate-950/60 border-slate-200/70 dark:border-slate-800/70 opacity-90 hover:opacity-100 hover:bg-white dark:hover:bg-slate-900"
            }`}
        >
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 lg:gap-0">
                {/* 1. Identity & Status (All the way to the left) */}
                <div className="flex flex-col items-start text-left space-y-1 w-full lg:w-56 xl:w-64 shrink-0 min-w-0 lg:pr-4">
                    <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm tracking-tight truncate max-w-full" title={displayName}>
                        {displayName}
                    </h3>
                    {primaryUrl && (
                        <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate max-w-full"
                        >
                            <span className="truncate">{primaryUrl}</span>
                            <span className="text-[10px]">↗</span>
                        </a>
                    )}
                    <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            indexer.enable
                                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-400/20 dark:ring-slate-700/50"
                        }`}
                    >
                        <span
                            className={`w-1.5 h-1.5 rounded-full ${
                                indexer.enable ? "bg-emerald-500 animate-pulse" : "bg-slate-400 dark:bg-slate-600"
                            }`}
                        />
                        {indexer.enable ? "Active" : "Inactive"}
                    </span>
                </div>

                {/* Middle 3 sections (Equally Spread & Centered) */}
                <div className="w-full flex-1 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 items-center">
                    {/* 2. Sync Profile */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 lg:px-3 lg:border-l lg:border-slate-200/60 dark:lg:border-slate-800/80">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            Sync Profile
                        </span>
                        <div className="relative inline-flex items-center">
                            <CustomSelect
                                value={String(indexer.appProfileId)}
                                onChange={handleProfileChange}
                                disabled={isAnyActionRunning}
                                options={availableSyncProfiles.map((p) => ({ value: String(p.id), label: p.name }))}
                                size="xs"
                                aria-label="Change sync profile"
                            />
                            {isProfileRunning && (
                                <div className="absolute -right-5 top-1/2 -translate-y-1/2">
                                    <svg className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                    </svg>
                                </div>
                            )}
                        </div>
                        <span className="text-[11px] text-slate-400 dark:text-slate-400 font-medium block">
                            {syncProfile?.minimumSeeders ?? 0} min seeders
                        </span>
                    </div>

                    {/* 3. RSS Feed */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 sm:border-l sm:border-slate-200/60 dark:sm:border-slate-800/80 px-3">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            RSS Feed
                        </span>
                        <div>
                            {syncProfile?.enableRss ? (
                                <span className="w-22 inline-flex items-center justify-center text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 py-1 rounded-lg border border-emerald-200/60 dark:border-emerald-900/50 shadow-2xs">
                                    ✓ Enabled
                                </span>
                            ) : (
                                <span className="w-22 inline-flex items-center justify-center text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 py-1 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
                                    ✕ Disabled
                                </span>
                            )}
                        </div>
                    </div>

                    {/* 4. Search Modes */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 sm:border-l sm:border-slate-200/60 dark:sm:border-slate-800/80 px-3">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            Search Modes
                        </span>
                        <div className="flex flex-col items-center gap-1">
                            <span
                                className={`w-22 text-center justify-center inline-flex items-center text-[11px] font-semibold py-0.5 rounded-lg border ${
                                    syncProfile?.enableAutomaticSearch
                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900/50 shadow-2xs"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200/60 dark:border-slate-700/60"
                                }`}
                            >
                                {syncProfile?.enableAutomaticSearch ? "✓ Auto" : "✕ Auto"}
                            </span>
                            <span
                                className={`w-22 text-center justify-center inline-flex items-center text-[11px] font-semibold py-0.5 rounded-lg border ${
                                    syncProfile?.enableInteractiveSearch
                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900/50 shadow-2xs"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200/60 dark:border-slate-700/60"
                                }`}
                            >
                                {syncProfile?.enableInteractiveSearch ? "✓ Search" : "✕ Search"}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 5. Actions (All the way to the right) */}
                <div className="flex flex-col items-center sm:items-end w-full lg:w-32 xl:w-36 shrink-0 lg:border-l lg:border-slate-200/60 dark:lg:border-slate-800/80 lg:pl-4">
                    <div className="flex flex-col items-center space-y-1.5">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            Actions
                        </span>
                        <div className="flex flex-col items-center gap-1.5 w-full">
                            {/* Toggle Enable / Disable */}
                            <button
                                type="button"
                                onClick={() => onToggleActive(indexer.id, indexer.enable)}
                                disabled={isAnyActionRunning}
                                className={`w-24 inline-flex items-center justify-center gap-1.5 py-1 rounded-xl text-xs font-semibold transition-all shadow-2xs cursor-pointer ${
                                    isToggleRunning
                                        ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                        : indexer.enable
                                        ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/70 border border-rose-200 dark:border-rose-800/60 dark:hover:border-rose-700 dark:hover:text-rose-200 active:bg-rose-200 shadow-rose-950/5"
                                        : "text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 border border-blue-600"
                                }`}
                            >
                                {isToggleRunning ? (
                                    <>
                                        <svg className="w-3.5 h-3.5 animate-spin text-slate-400" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                        </svg>
                                        <span>...</span>
                                    </>
                                ) : indexer.enable ? (
                                    <span>Disable</span>
                                ) : (
                                    <span>Enable</span>
                                )}
                            </button>

                            {/* Unlink Action */}
                            <button
                                type="button"
                                onClick={handleUnlinkClick}
                                disabled={isAnyActionRunning}
                                title="Unlink indexer from this tracker"
                                className={`w-24 inline-flex items-center justify-center gap-1 py-1 rounded-xl text-xs font-medium transition-all shadow-2xs cursor-pointer border ${
                                    isConfirmingUnlink
                                        ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600 font-semibold shadow-rose-950/10"
                                        : "text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white"
                                }`}
                            >
                                {isUnlinkRunning ? (
                                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                    </svg>
                                ) : isConfirmingUnlink ? (
                                    "Confirm?"
                                ) : (
                                    <span>Unlink</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
