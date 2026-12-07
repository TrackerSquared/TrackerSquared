import { getApiErrorMessage, isAxiosError, messageFromBody } from "./client.ts";

const FALLBACK = "Couldn't import from Prowlarr.";

// Turns a failed import (or a failed candidates fetch) into something to show.
// Prowlarr's own failures get their own wording, since the server's text
// doesn't say what to do about them. The rest (bad selection, a missing
// indexer, the tracker already existing) are readable as the server sends them.
export function importErrorMessage(err: unknown): string {
    if (!isAxiosError(err)) return getApiErrorMessage(err, FALLBACK);
    const status = err.response?.status;
    const body = messageFromBody(err.response?.data);
    if (status === 403) return "Prowlarr rejected Tracker Squared's API key. Check it in Settings → Integrations.";
    if (status === 502) return "Couldn't reach Prowlarr. Check that it's running.";
    if (status === 400 && body === "prowlarr not configured") {
        return "Prowlarr isn't set up yet. Connect it in Settings → Integrations.";
    }
    // Only the server's text: axios's own "Request failed with status code 500" says nothing useful.
    return body || FALLBACK;
}
