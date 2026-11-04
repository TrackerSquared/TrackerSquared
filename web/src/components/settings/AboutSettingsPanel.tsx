import { useVersion } from "../../hooks/useVersion";
import { formatVersion, formatCommit } from "../../utils/version";

export function AboutSettingsPanel() {
    const { version, isLoading, error } = useVersion();

    const displayVersion = error ? "Unavailable" : formatVersion(version?.version);
    const displayCommit = error ? "Unable to load build info" : formatCommit(version?.commit);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">About & System</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Instance runtime metrics, security encryption, and software details.</p>
                </div>
            </div>

            {/* Software Information Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-lg shadow-sm">
                        T²
                    </div>
                    <div>
                        <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">Tracker Squared</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Self-hosted private tracker analytics, automations, and sync hub.</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800">
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Version</span>
                        {isLoading ? (
                            <div className="mt-1 space-y-1.5 py-0.5">
                                <div className="h-5 w-20 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                                <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                            </div>
                        ) : (
                            <>
                                <p className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                                    {displayVersion}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {displayCommit}
                                </p>
                            </>
                        )}
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800">
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Backend Architecture</span>
                        <p className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">Go HTTP & SQLite</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Embedded database</p>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800">
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Frontend Stack</span>
                        <p className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">React 19 & Tailwind 4</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Vite SPA</p>
                    </div>
                </div>
            </div>

            {/* Credential Encryption & Security */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                            </svg>
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Credential Encryption Active</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">All stored API keys, passkeys, and passwords are protected.</p>
                        </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        AES-256 GCM
                    </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">Master Secret Key</p>
                    <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        Credentials in the database are encrypted at rest using a 32-byte key derived from the
                        <code className="mx-1 px-1.5 py-0.5 bg-slate-200/80 dark:bg-slate-800 rounded text-slate-800 dark:text-slate-200 font-mono text-[11px]">SECRET_KEY</code>
                        environment variable. Ensure this key is safely backed up to retain access to stored credentials across deployments.
                    </p>
                </div>
            </div>
        </div>
    );
}
