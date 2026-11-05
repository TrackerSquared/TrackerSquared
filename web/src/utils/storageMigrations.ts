import { migrateStoredKeys, storageKey } from "./viewState.ts";

// Keys saved under older names, moved to the tracker_squared:<area>:<name>
// form when the app loads. The user settings key keeps its name: it's the
// settings store, not view state.
const MOVES = [
    ["tracker_squared_visible_columns_v4", storageKey("trackers", "columns")],
    ["pathways:filters", storageKey("pathways", "filters")],
    ["tracker_squared_hide_userscript_banner", storageKey("userscripts", "hide_banner")],
    ["tracker_squared_skip_userscript_modal", storageKey("userscripts", "skip_install_modal")],
    ["tracker_squared_userscript_overrides", storageKey("userscripts", "overrides")],
    ["tracker_squared_draft_automation", storageKey("automations", "draft")],
] as const;

export function migrateStorage(): void {
    migrateStoredKeys(MOVES);
}
