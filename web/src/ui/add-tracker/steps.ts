// The add tracker wizard's steps, in order. "api" and "userscript" are only
// shown when the chosen tracker supports them, and "integrations" only when
// qui or Prowlarr is connected.
export type AddTrackerStep = "details" | "api" | "userscript" | "integrations" | "sources" | "summary";
