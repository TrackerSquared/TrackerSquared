import { storageKey } from "./viewState";

// After the server is upgraded, a tab opened on the old build still asks for
// the old build's code files, which are gone. Vite reports that as a
// `vite:preloadError`; reloading picks up the new build.
//
// One reload per window: if the code is still missing straight after a
// reload, something else is wrong, so the error is let through to the error
// screen rather than reloading in a loop.

const RELOADED_AT = storageKey("app", "stale_build_reload");
const RETRY_WINDOW_MS = 10_000;

export function reloadOnStaleBuild(): void {
    window.addEventListener("vite:preloadError", (event) => {
        try {
            const last = Number(sessionStorage.getItem(RELOADED_AT));
            if (Date.now() - last < RETRY_WINDOW_MS) return;
            sessionStorage.setItem(RELOADED_AT, String(Date.now()));
        } catch {
            // Without storage there's no loop guard, so don't reload.
            return;
        }
        event.preventDefault();
        window.location.reload();
    });
}
