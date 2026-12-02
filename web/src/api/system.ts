import apiClient from "./client.ts";
import type { ChangelogEntry, SystemVersion } from "../types/system.ts";
import { parseChangelog } from "../utils/changelog.ts";

export async function getVersion(): Promise<SystemVersion> {
    const { data } = await apiClient.get<SystemVersion>("/system/version");
    return data;
}

// The server sends CHANGELOG.md as markdown.
export async function getChangelog(): Promise<ChangelogEntry[]> {
    const { data } = await apiClient.get<string>("/system/changelog", { responseType: "text" });
    return parseChangelog(data);
}
