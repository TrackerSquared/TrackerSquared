import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queries } from "../api/queries";
import { checkVersion } from "../api/system";
import { getApiErrorMessage } from "../api/client";

// A check usually answers in a few milliseconds, which reads as nothing having
// happened. Holding the "checking" state this long makes each click visible.
const MIN_CHECK_MS = 600;

export interface UseCheckVersionResult {
    // Asks the server to check GitHub now. Ignored while a check is running.
    check: () => Promise<void>;
    isChecking: boolean;
    // When the last check from this page succeeded, as ms since the epoch.
    checkedAt: number | null;
    // Why the last check failed, such as "could not reach github". Cleared by the next check.
    error: string | null;
}

export function useCheckVersion(): UseCheckVersionResult {
    const queryClient = useQueryClient();
    const [isChecking, setIsChecking] = useState(false);
    const [checkedAt, setCheckedAt] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    // A ref as well as state, so a double click can't start two checks before the re-render.
    const running = useRef(false);

    const check = useCallback(async () => {
        if (running.current) return;
        running.current = true;
        setIsChecking(true);
        setError(null);
        const minWait = new Promise((resolve) => setTimeout(resolve, MIN_CHECK_MS));
        try {
            const [version] = await Promise.all([checkVersion(), minWait]);
            queryClient.setQueryData(queries.system.version().queryKey, version);
            setCheckedAt(Date.now());
            // A newer release replaces the embedded changelog on the server.
            void queryClient.invalidateQueries({ queryKey: queries.system.changelog().queryKey });
        } catch (err) {
            await minWait;
            setCheckedAt(null);
            setError(getApiErrorMessage(err, "Couldn't check for updates"));
        } finally {
            running.current = false;
            setIsChecking(false);
        }
    }, [queryClient]);

    return { check, isChecking, checkedAt, error };
}
