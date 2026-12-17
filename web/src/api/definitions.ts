import apiClient from "./client";
import { definitionsChanged } from "./invalidation";
import type { DefinitionDTO, StepDef } from "../types/tracker";
import type { PreviewFetchStep, PreviewProcessStep, PreviewSource } from "../types/definitionPreview";

const api = apiClient;

export async function getDefinitions(): Promise<DefinitionDTO[]> {
    try {
        const { data } = await api.get<DefinitionDTO[]>("/definitions");
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error("Failed to fetch definitions", error);
        throw error;
    }
}

export async function getDefinition(slug: string): Promise<DefinitionDTO> {
    try {
        const { data } = await api.get<DefinitionDTO>(`/definitions/${encodeURIComponent(slug)}`);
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
        definitionsChanged();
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
        definitionsChanged();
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
        definitionsChanged();
    } catch (error) {
        console.error(`Failed to upload icon for definition ${slug}`, error);
        throw error;
    }
}

export async function deleteDefinitionIcon(slug: string): Promise<void> {
    try {
        await api.delete(`/definitions/${encodeURIComponent(slug)}/icon`);
        definitionsChanged();
    } catch (error) {
        console.error(`Failed to delete icon for definition ${slug}`, error);
        throw error;
    }
}

// Runs draft steps against a tracker and returns each step's raw response,
// stopping at the first that fails. No client timeout: the server spaces
// requests to one tracker apart, so several steps take a while, and it bounds
// each request itself. Bad input (400), an unknown tracker (404) or a tracker
// without saved credentials (400) throw.
export async function previewFetch(source: PreviewSource, steps: StepDef[]): Promise<PreviewFetchStep[]> {
    const { data } = await api.post<{ steps: PreviewFetchStep[] }>("/definitions/preview/fetch", { ...source, steps }, { timeout: 0 });
    return data.steps;
}

// Reads the fields out of bodies already fetched, one per step, without
// asking the tracker again. A body that wasn't JSON is sent as null.
export async function previewProcess(steps: StepDef[], bodies: unknown[]): Promise<PreviewProcessStep[]> {
    const { data } = await api.post<{ steps: PreviewProcessStep[] }>("/definitions/preview/process", { steps, bodies });
    return data.steps;
}

// Turns a definition from YAML into the JSON the form uses, or the other way,
// without saving it. A draft converts even when it isn't complete enough to
// save; YAML that doesn't read as a definition throws, saying where.
export async function convertDefinitionToJson(yaml: string): Promise<DefinitionDTO> {
    const { data } = await api.post<DefinitionDTO>("/definitions/convert", yaml, {
        params: { format: "json" },
        headers: { "Content-Type": "application/yaml" },
    });
    return data;
}

export async function convertDefinitionToYaml(definition: DefinitionDTO): Promise<string> {
    const { data } = await api.post<string>("/definitions/convert", definition, {
        params: { format: "yaml" },
        headers: { "Content-Type": "application/json", Accept: "application/yaml" },
        responseType: "text",
    });
    return data;
}
