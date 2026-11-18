import apiClient from "./client.ts";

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

export async function getUserscripts(): Promise<UserscriptMetadata[]> {
    try {
        const { data } = await apiClient.get<UserscriptMetadata[]>("/userscripts");
        return Array.isArray(data) ? data : [];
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

// The download link for one install. The key is required: the server embeds
// it in the script and in its update URL, so updates keep using it.
export function getUserscriptDownloadUrl(slug: string, apiKey: string, params?: UserscriptUrlParams): string {
    const query = new URLSearchParams({ api_key: apiKey });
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
    return `/userscripts/${encodeURIComponent(slug)}.user.js?${query.toString()}`;
}
