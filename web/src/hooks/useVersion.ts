import { useEffect, useState, useCallback } from "react";
import { getVersion } from "../api/system";
import type { SystemVersion } from "../types/system";

export interface UseVersionResult {
    version: SystemVersion | null;
    isLoading: boolean;
    error: Error | null;
    refetch: () => void;
}

export function useVersion(): UseVersionResult {
    const [version, setVersion] = useState<SystemVersion | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    const fetchVersion = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const data = await getVersion();
            setVersion(data);
        } catch (err) {
            setError(err instanceof Error ? err : new Error(String(err)));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;

        getVersion()
            .then((data) => {
                if (isMounted) {
                    setVersion(data);
                    setIsLoading(false);
                }
            })
            .catch((err) => {
                if (isMounted) {
                    setError(err instanceof Error ? err : new Error(String(err)));
                    setIsLoading(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, []);

    return { version, isLoading, error, refetch: fetchVersion };
}
