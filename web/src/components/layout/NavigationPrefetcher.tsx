import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../context/SettingsContext";
import { preloadAllPages, prefetchLink } from "../../routes";

// How long the pointer has to rest on a link before its data is fetched, so
// sweeping across the navbar doesn't fetch every page.
const HOVER_INTENT_MS = 60;

// The in-app link an event happened on, if any.
function linkUrl(target: EventTarget | null): URL | null {
    const anchor = target instanceof Element ? target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank") return null;
    const url = new URL(anchor.href);
    return url.origin === window.location.origin ? url : null;
}

/**
 * Gets the next page ready before it's opened. Every page's code downloads
 * once the browser is idle, and hovering or focusing any in-app link fetches
 * that page's data (see routes.ts). One listener on the document covers every
 * link, so links themselves need nothing extra.
 */
export function NavigationPrefetcher() {
    const queryClient = useQueryClient();
    const { settings } = useSettings();

    useEffect(() => {
        const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1000));
        const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
        const handle = idle(() => preloadAllPages());
        return () => cancelIdle(handle);
    }, []);

    useEffect(() => {
        let timer: number | undefined;
        let pending: string | null = null;
        const prefetch = (url: URL) => prefetchLink(url, { queryClient, settings });

        const onPointerOver = (e: PointerEvent) => {
            const url = linkUrl(e.target);
            if (!url || url.href === pending) return;
            window.clearTimeout(timer);
            pending = url.href;
            timer = window.setTimeout(() => prefetch(url), HOVER_INTENT_MS);
        };
        const onPointerOut = (e: PointerEvent) => {
            // Still inside the same link (moving between its children).
            if (linkUrl(e.relatedTarget)?.href === pending) return;
            window.clearTimeout(timer);
            pending = null;
        };
        // Touch has no hover, so the press itself is the signal.
        const onPointerDown = (e: PointerEvent) => {
            const url = linkUrl(e.target);
            if (url) prefetch(url);
        };
        const onFocusIn = (e: FocusEvent) => {
            const url = linkUrl(e.target);
            if (url) prefetch(url);
        };

        document.addEventListener("pointerover", onPointerOver);
        document.addEventListener("pointerout", onPointerOut);
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("focusin", onFocusIn);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("pointerover", onPointerOver);
            document.removeEventListener("pointerout", onPointerOut);
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("focusin", onFocusIn);
        };
    }, [queryClient, settings]);

    return null;
}
