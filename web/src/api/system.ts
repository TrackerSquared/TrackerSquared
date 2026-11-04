import apiClient from "./client.ts";
import type { SystemVersion } from "../types/system.ts";

let cachedVersion: SystemVersion | null = null;

export async function getVersion(): Promise<SystemVersion> {
    if (cachedVersion) {
        return cachedVersion;
    }
    const { data } = await apiClient.get<SystemVersion>("/version");
    cachedVersion = data;
    return data;
}

export function clearVersionCache(): void {
    cachedVersion = null;
}
