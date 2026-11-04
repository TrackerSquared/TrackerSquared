import apiClient from "./client";
import queryCache from "../utils/cache";

export interface UserscriptMetadata {
    name: string;
    version: string;
    // The tracker definition's slug; the script is served as /userscripts/<slug>.user.js.
    slug: string;
    base_url: string;
    matches: string[];
    cooldown_minutes: number;
    // Consecutive failed scrapes allowed before the script backs off.
    retry_count: number;
    // How long it waits after too many failures before trying again.
    backoff_minutes: number;
}

export async function getUserscripts(forceRefresh = false): Promise<UserscriptMetadata[]> {
    const cacheKey = "userscripts:all";
    if (!forceRefresh) {
        const cached = queryCache.get<UserscriptMetadata[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await apiClient.get<UserscriptMetadata[]>("/userscripts");
        const list = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, list, 600_000); // 10 minutes
        return list;
    } catch (error) {
        console.error("Failed to fetch available userscripts", error);
        return [];
    }
}

export async function getUserscriptsList(): Promise<string[]> {
    try {
        const list = await getUserscripts();
        return list.map((s) => s.slug);
    } catch (error) {
        console.error("Failed to fetch available userscripts list", error);
        return [];
    }
}

export interface UserscriptUrlParams {
    cooldown?: number;
    notifs?: number;
    retries?: number;
    backoff?: number;
}

export function getUserscriptDownloadUrl(slug: string, params?: UserscriptUrlParams): string {
    const query = new URLSearchParams();
    if (params?.cooldown !== undefined && params.cooldown >= 0) {
        query.set("cooldown", params.cooldown.toString());
    }
    if (params?.notifs !== undefined && params.notifs >= 0) {
        query.set("notifs", params.notifs.toString());
    }
    if (params?.retries !== undefined && params.retries >= 0) {
        query.set("retries", params.retries.toString());
    }
    if (params?.backoff !== undefined && params.backoff >= 0) {
        query.set("backoff", params.backoff.toString());
    }
    const qs = query.toString();
    const base = `/userscripts/${encodeURIComponent(slug)}.user.js`;
    return qs ? `${base}?${qs}` : base;
}
