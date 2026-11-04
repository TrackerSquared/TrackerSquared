import { useState, useEffect, useCallback } from "react";
import { getUserscripts, type UserscriptMetadata } from "../api/userscripts";

export function useUserscripts() {
    const [scripts, setScripts] = useState<UserscriptMetadata[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const refresh = useCallback(async () => {
        setIsLoading(true);
        try {
            const list = await getUserscripts();
            setScripts(list);
        } catch (err) {
            console.error("Failed to load userscripts", err);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        let ignore = false;
        getUserscripts()
            .then((list) => {
                if (!ignore) {
                    setScripts(list);
                    setIsLoading(false);
                }
            })
            .catch((err) => {
                console.error("Failed to load userscripts", err);
                if (!ignore) {
                    setIsLoading(false);
                }
            });

        return () => {
            ignore = true;
        };
    }, []);

    const hasUserscript = useCallback(
        (slug?: string | null): boolean => {
            if (!slug) return false;
            const target = slug.toLowerCase().trim();
            return scripts.some((s) => s.slug === target);
        },
        [scripts]
    );

    return {
        scripts,
        hasUserscript,
        isLoading,
        refresh,
    };
}
