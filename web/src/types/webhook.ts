export interface WebhookDTO {
    name: string;
    url: string;
}

export type WebhookServiceType = "discord" | "telegram" | "slack" | "gotify" | "pushover" | "ntfy" | "generic";

export function detectWebhookService(url: string): WebhookServiceType {
    const lower = (url || "").toLowerCase().trim();
    if (lower.startsWith("discord://") || lower.includes("discord.com/api/webhooks")) return "discord";
    if (lower.startsWith("telegram://") || lower.includes("api.telegram.org")) return "telegram";
    if (lower.startsWith("slack://") || lower.includes("hooks.slack.com")) return "slack";
    if (lower.startsWith("gotify://")) return "gotify";
    if (lower.startsWith("pushover://")) return "pushover";
    if (lower.startsWith("ntfy://")) return "ntfy";
    return "generic";
}
