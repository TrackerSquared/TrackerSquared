import apiClient from "./client.ts";
import type { ApiKey, CreatedApiKey } from "../types/apiKeys.ts";

// Every key endpoint needs a session; calling one with an API key is a 403.

export async function listApiKeys(): Promise<ApiKey[]> {
    const { data } = await apiClient.get<ApiKey[]>("/auth/keys");
    return data;
}

// Every scope a key can be given, sorted, e.g. "trackers:read".
export async function listKeyScopes(): Promise<string[]> {
    const { data } = await apiClient.get<string[]>("/auth/keys/scopes");
    return data;
}

// 400 for a blank name, no scopes or an unknown scope.
export async function createApiKey(name: string, scopes: string[]): Promise<CreatedApiKey> {
    const { data } = await apiClient.post<CreatedApiKey>("/auth/keys", { name, scopes });
    return data;
}

// An ingest-only key tied to one tracker, recorded against this browser's
// User-Agent. Every install makes a new one, so revoking one install leaves
// the others working.
export async function createUserscriptKey(slug: string): Promise<CreatedApiKey> {
    const { data } = await apiClient.post<CreatedApiKey>("/auth/keys/userscripts", { slug });
    return data;
}

// 404 for an unknown id.
export async function revokeApiKey(id: number): Promise<void> {
    await apiClient.delete(`/auth/keys/${id}`);
}
