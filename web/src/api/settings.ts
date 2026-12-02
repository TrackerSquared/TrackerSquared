import apiClient, { isAxiosError } from "./client";
import type { WebhookDTO } from "../types/webhook";
import { webhooksChanged } from "./invalidation";
import type { GeneralSettings, GeneralSettingKey } from "../types/settings";

const api = apiClient;

export async function getWebhooks(): Promise<WebhookDTO[]> {
    try {
        const { data } = await api.get<WebhookDTO[]>("/settings/webhooks");
        return Array.isArray(data) ? data : [];
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return [];
        }
        console.error("Failed to fetch webhooks", err);
        throw err;
    }
}

export async function addWebhook(dto: WebhookDTO): Promise<void> {
    try {
        await api.post("/settings/webhooks", dto);
        webhooksChanged();
    } catch (err) {
        console.error("Failed to add webhook", err);
        throw err;
    }
}

export async function testWebhook(name: string): Promise<void> {
    try {
        await api.post(`/settings/webhooks/${encodeURIComponent(name)}/test`);
    } catch (err) {
        console.error(`Failed to test webhook ${name}`, err);
        throw err;
    }
}

export async function deleteWebhook(name: string): Promise<void> {
    try {
        await api.delete(`/settings/webhooks/${encodeURIComponent(name)}`);
        webhooksChanged();
    } catch (err) {
        console.error(`Failed to delete webhook ${name}`, err);
        throw err;
    }
}

export async function getGeneralSettings(): Promise<GeneralSettings> {
    try {
        const { data } = await api.get<GeneralSettings>("/settings");
        return data;
    } catch (err) {
        console.error("Failed to fetch general settings", err);
        throw err;
    }
}

export async function getGeneralSettingDefaults(): Promise<GeneralSettings> {
    try {
        const { data } = await api.get<GeneralSettings>("/settings/defaults");
        return data;
    } catch (err) {
        console.error("Failed to fetch general setting defaults", err);
        throw err;
    }
}

// Takes the same JSON types GET returns; keys left out of the body are unchanged.
export async function patchGeneralSetting<K extends GeneralSettingKey>(key: K, value: GeneralSettings[K]): Promise<void> {
    try {
        await api.patch("/settings", { [key]: value });
    } catch (err) {
        console.error(`Failed to update setting ${key}`, err);
        throw err;
    }
}

// Removes the stored value so the server's default applies again.
export async function resetGeneralSetting(key: GeneralSettingKey): Promise<void> {
    try {
        await api.delete(`/settings/${encodeURIComponent(key)}`);
    } catch (err) {
        console.error(`Failed to reset setting ${key}`, err);
        throw err;
    }
}
