import apiClient from "./client.ts";
import type { SystemVersion } from "../types/system.ts";

export async function getVersion(): Promise<SystemVersion> {
    const { data } = await apiClient.get<SystemVersion>("/version");
    return data;
}
