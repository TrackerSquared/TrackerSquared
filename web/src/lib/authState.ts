import { useSyncExternalStore } from "react";
import { setUnauthorizedHandler } from "../api/client.ts";
import { queryClient } from "./queryClient.ts";
import { storageKey } from "../utils/viewState.ts";

/**
 * Whether the app is signed in, as far as the browser knows. It starts as
 * "authed" so the app renders straight away from the saved cache; the server
 * is the judge, and the first 401 from any request switches it to
 * "loggedOut", which AuthGate turns into the sign-in screen.
 *
 * This lives outside React because the axios interceptor reports 401s, and
 * that runs before the first render (main.tsx prefetches the opening page).
 */
export type AuthState = "authed" | "loggedOut";

let state: AuthState = "authed";
const listeners = new Set<() => void>();

function setState(next: AuthState) {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
}

// Removes everything the server told us, in memory and saved, so it can't be
// read from this browser while signed out. Clearing the client first means the
// persister's next save writes an empty cache rather than the old one.
// Device preferences (theme, layouts, filters) aren't server data and stay.
function wipeSessionData() {
    void queryClient.cancelQueries();
    queryClient.clear();
    try {
        localStorage.removeItem(storageKey("query", "cache"));
    } catch {
        // Storage unavailable: nothing was saved.
    }
}

// Other tabs share the saved cache, so they have to sign out too, or one of
// them would save its in-memory copy straight back. Signing in reopens them.
type AuthMessage = "loggedOut" | "loggedIn";
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("tracker_squared:auth");

if (channel) {
    channel.onmessage = (event: MessageEvent<AuthMessage>) => {
        if (event.data === "loggedOut") {
            signOutHere();
        } else if (event.data === "loggedIn") {
            setState("authed");
        }
    };
}

// Only the first report counts. The requests that were in flight when the
// session ended all come back 401 too, and wiping again for each of them
// would cancel the sign-in screen's own status check.
function signOutHere(): boolean {
    if (state === "loggedOut") return false;
    wipeSessionData();
    setState("loggedOut");
    return true;
}

/** The session has ended (a 401, or the user logged out). */
export function reportLoggedOut(): void {
    if (signOutHere()) channel?.postMessage("loggedOut" satisfies AuthMessage);
}

/** A login succeeded, so the browser now holds a session cookie. */
export function reportLoggedIn(): void {
    setState("authed");
    channel?.postMessage("loggedIn" satisfies AuthMessage);
}

export function getAuthState(): AuthState {
    return state;
}

export function subscribeAuthState(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useAuthState(): AuthState {
    return useSyncExternalStore(subscribeAuthState, getAuthState);
}

setUnauthorizedHandler(reportLoggedOut);
