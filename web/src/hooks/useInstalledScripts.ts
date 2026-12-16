import { useCallback, useEffect, useMemo, useState } from "react";
import { userscriptKey, type UserscriptValues } from "../utils/userscriptParams";

// What a script installed in this browser reports about itself in its
// ts:userscript-pong.
export interface InstalledScriptState extends UserscriptValues {
    version: string;
    name?: string;
    // The first characters of the script's API key. Scripts from before
    // version 16 don't report one.
    keyPrefix?: string;
}

interface PongDetail {
    slug?: unknown;
    version?: unknown;
    name?: unknown;
    cooldown_minutes?: unknown;
    cooldown_notif?: unknown;
    retry_count?: unknown;
    backoff_minutes?: unknown;
    key_prefix?: unknown;
}

// Pong values may arrive as numbers or strings; 0 is a real value (e.g. no retries).
function pongNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
}

function pongString(value: unknown): string | undefined {
    return typeof value === "string" && value ? value : undefined;
}

// The userscripts installed in this browser, by userscriptKey(slug), from
// their ts:userscript-pong. `keyPrefixes` is the key prefix each one reported,
// for matching against the server's keys. `forgetSettings` drops a script's
// reported settings, so a reinstall falls back to the defaults.
export function useInstalledScripts() {
    const [scripts, setScripts] = useState<Record<string, InstalledScriptState>>({});

    useEffect(() => {
        const handlePong = (e: Event) => {
            const detail = (e as CustomEvent<PongDetail | undefined>).detail;
            const slug = pongString(detail?.slug);
            if (!detail || !slug) return;
            setScripts((prev) => ({
                ...prev,
                [userscriptKey(slug)]: {
                    version: detail.version === undefined || detail.version === null || detail.version === "" ? "unknown" : String(detail.version),
                    name: pongString(detail.name),
                    keyPrefix: pongString(detail.key_prefix),
                    cooldownMinutes: pongNumber(detail.cooldown_minutes),
                    cooldownNotifs: pongNumber(detail.cooldown_notif),
                    retryCount: pongNumber(detail.retry_count),
                    backoffMinutes: pongNumber(detail.backoff_minutes),
                },
            }));
        };
        window.addEventListener("ts:userscript-pong", handlePong);
        // Scripts answer once as the page loads, before this mounts, so ask again.
        window.dispatchEvent(new CustomEvent("ts:userscript-ping"));
        return () => window.removeEventListener("ts:userscript-pong", handlePong);
    }, []);

    const keyPrefixes = useMemo(() => {
        const prefixes: Record<string, string> = {};
        for (const [slug, script] of Object.entries(scripts)) {
            if (script.keyPrefix) prefixes[slug] = script.keyPrefix;
        }
        return prefixes;
    }, [scripts]);

    const forgetSettings = useCallback((slug: string) => {
        const key = userscriptKey(slug);
        setScripts((prev) => {
            if (!prev[key]) return prev;
            const { version, name, keyPrefix } = prev[key];
            return { ...prev, [key]: { version, name, keyPrefix } };
        });
    }, []);

    return { scripts, keyPrefixes, forgetSettings };
}
