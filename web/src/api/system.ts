import apiClient from "./client.ts";
import type { ChangelogEntry, SystemInfo, SystemVersion } from "../types/system.ts";
import { parseChangelog } from "../utils/changelog.ts";

export async function getInfo(): Promise<SystemInfo> {
    const { data } = await apiClient.get<SystemInfo>("/system/info");
    return data;
}

export async function getVersion(): Promise<SystemVersion> {
    const { data } = await apiClient.get<SystemVersion>("/system/version");
    return data;
}

// Asks GitHub now, even with automatic update checks off, and returns the fresh version.
export async function checkVersion(): Promise<SystemVersion> {
    const { data } = await apiClient.post<SystemVersion>("/system/version");
    return data;
}

// The server sends CHANGELOG.md as markdown.
export async function getChangelog(): Promise<ChangelogEntry[]> {
    const { data } = await apiClient.get<string>("/system/changelog", { responseType: "text" });
    return parseChangelog(data);
}
