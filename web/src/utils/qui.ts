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
