import type { QuiGroup } from "../types/qui.ts";
import { bytesToString } from "./format.ts";

// "3 torrents · 1.2 GiB", for showing a qui tracker group in a list.
export function describeQuiGroup(group: QuiGroup): string {
    return `${group.torrents} torrent${group.torrents === 1 ? "" : "s"} · ${bytesToString(group.size)}`;
}

// Groups with torrents first, then empty ones, each alphabetically. An empty
// group is still listed: a new tracker may simply have nothing seeding yet.
export function sortQuiGroups(groups: QuiGroup[]): QuiGroup[] {
    return [...groups].sort((a, b) => {
        if ((a.torrents > 0) !== (b.torrents > 0)) return a.torrents > 0 ? -1 : 1;
        return a.group.localeCompare(b.group);
    });
}

// What to tell the user when a request through qui fails, by the server's status.
// A 400 carries the server's own reason (an unsupported qui version, qui not set
// up, no API key), so that is shown as it is.
export function quiErrorText(status: number | undefined, message: string | undefined): string {
    switch (status) {
        case 400:
            return message?.trim() || "qui rejected the request.";
        case 403:
            return "qui rejected the API key. Check it in Settings → Integrations.";
        case 502:
            return "Couldn't reach qui. Check the URL and that qui is running.";
        default:
            return "Something went wrong talking to qui.";
    }
}
