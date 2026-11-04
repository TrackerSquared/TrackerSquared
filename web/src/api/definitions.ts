import apiClient from "./client";
import queryCache from "../utils/cache";
import type { DefinitionDTO } from "../types/tracker";

const api = apiClient;

export async function getDefinitions(forceRefresh = false): Promise<DefinitionDTO[]> {
    const cacheKey = "definitions:all";
    if (!forceRefresh) {
        const cached = queryCache.get<DefinitionDTO[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<DefinitionDTO[]>("/definitions");
        const defs = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, defs, 600_000); // 10 minutes
        return defs;
    } catch (error) {
        console.error("Failed to fetch definitions", error);
        throw error;
    }
}

export async function getDefinition(slug: string, forceRefresh = false): Promise<DefinitionDTO> {
    const cacheKey = `definition:${slug}`;
    if (!forceRefresh) {
        const cached = queryCache.get<DefinitionDTO>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<DefinitionDTO>(`/definitions/${encodeURIComponent(slug)}`);
        queryCache.set(cacheKey, data, 600_000);
        return data;
    } catch (error) {
        console.error(`Failed to fetch definition ${slug}`, error);
        throw error;
    }
}

export async function getDefinitionYaml(slug: string): Promise<string> {
    try {
        const { data } = await api.get<string>(`/definitions/${encodeURIComponent(slug)}`, {
            params: { format: "yaml" },
            responseType: "text",
            headers: {
                Accept: "application/yaml, text/yaml, text/plain",
            },
        });
        return typeof data === "string" ? data : String(data);
    } catch (error) {
        console.error(`Failed to fetch definition yaml for ${slug}`, error);
        throw error;
    }
}

export async function createDefinition(content: string | DefinitionDTO, isYaml = false): Promise<DefinitionDTO> {
    try {
        const headers: Record<string, string> = {
            "Content-Type": isYaml ? "application/yaml" : "application/json",
        };
        const { data } = await api.post<DefinitionDTO>("/definitions", content, { headers });
        queryCache.invalidate("definitions");
        return data;
    } catch (error) {
        console.error("Failed to create definition", error);
        throw error;
    }
}

export async function updateDefinition(slug: string, content: string | DefinitionDTO, isYaml = false): Promise<DefinitionDTO> {
    try {
        const headers: Record<string, string> = {
            "Content-Type": isYaml ? "application/yaml" : "application/json",
        };
        const { data } = await api.put<DefinitionDTO>(`/definitions/${encodeURIComponent(slug)}`, content, { headers });
        queryCache.invalidate("definitions");
        queryCache.invalidate(`definition:${slug}`);
        return data;
    } catch (error) {
        console.error(`Failed to update definition ${slug}`, error);
        throw error;
    }
}

export function getDefinitionIconUrl(slug: string, cacheBuster?: string | number): string {
    const cleanSlug = encodeURIComponent(slug.trim());
    return cacheBuster
        ? `/api/definitions/${cleanSlug}/icon?t=${encodeURIComponent(String(cacheBuster))}`
        : `/api/definitions/${cleanSlug}/icon`;
}

export async function uploadDefinitionIcon(slug: string, file: File): Promise<void> {
    try {
        const formData = new FormData();
        formData.append("icon", file);
        await api.put(`/definitions/${encodeURIComponent(slug)}/icon`, formData, {
            headers: {
                "Content-Type": "multipart/form-data",
            },
        });
        queryCache.invalidate("definitions");
        queryCache.invalidate(`definition:${slug}`);
    } catch (error) {
        console.error(`Failed to upload icon for definition ${slug}`, error);
        throw error;
    }
}

export async function deleteDefinitionIcon(slug: string): Promise<void> {
    try {
        await api.delete(`/definitions/${encodeURIComponent(slug)}/icon`);
        queryCache.invalidate("definitions");
        queryCache.invalidate(`definition:${slug}`);
    } catch (error) {
        console.error(`Failed to delete icon for definition ${slug}`, error);
        throw error;
    }
}
