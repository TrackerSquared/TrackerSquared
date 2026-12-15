import { useEffect, useState } from "react";

// The key prefix each userscript installed in this browser uses, by tracker
// slug, from its ts:userscript-pong. Scripts from before version 16 don't
// report one, so their trackers are missing.
export function useInstalledKeyPrefixes(): Record<string, string> {
    const [prefixes, setPrefixes] = useState<Record<string, string>>({});

    useEffect(() => {
        const handlePong = (e: Event) => {
            const detail = (e as CustomEvent<{ slug?: unknown; key_prefix?: unknown }>).detail;
            const slug = detail?.slug;
            const prefix = detail?.key_prefix;
            if (typeof slug !== "string" || typeof prefix !== "string" || !slug || !prefix) return;
            setPrefixes((prev) => (prev[slug] === prefix ? prev : { ...prev, [slug]: prefix }));
        };
        window.addEventListener("ts:userscript-pong", handlePong);
        // Scripts answer once as the page loads, before this mounts, so ask again.
        window.dispatchEvent(new CustomEvent("ts:userscript-ping"));
        return () => window.removeEventListener("ts:userscript-pong", handlePong);
    }, []);

    return prefixes;
}
