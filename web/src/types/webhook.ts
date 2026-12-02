export interface WebhookDTO {
    name: string;
    url: string;
}

export type WebhookServiceType = "discord" | "telegram" | "slack" | "gotify" | "pushover" | "ntfy" | "generic";

// Parses the URL so the domain is matched against the real hostname, not anywhere in the string.
function matchesHost(url: string, domain: string, pathPrefix = "/"): boolean {
    try {
        const { hostname, pathname } = new URL(url);
        return (hostname === domain || hostname.endsWith(`.${domain}`)) && pathname.startsWith(pathPrefix);
    } catch {
        return false;
    }
}

export function detectWebhookService(url: string): WebhookServiceType {
    const lower = (url || "").toLowerCase().trim();
    if (lower.startsWith("discord://") || matchesHost(lower, "discord.com", "/api/webhooks")) return "discord";
    if (lower.startsWith("telegram://") || matchesHost(lower, "api.telegram.org")) return "telegram";
    if (lower.startsWith("slack://") || matchesHost(lower, "hooks.slack.com")) return "slack";
    if (lower.startsWith("gotify://")) return "gotify";
    if (lower.startsWith("pushover://")) return "pushover";
    if (lower.startsWith("ntfy://")) return "ntfy";
    return "generic";
}
