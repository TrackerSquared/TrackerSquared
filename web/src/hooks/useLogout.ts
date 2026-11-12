import { useState } from "react";
import { logout } from "../api/auth";
import { getApiErrorMessage, isUnauthorizedError } from "../api/client";
import { reportLoggedOut } from "../lib/authState";
import { useNotification } from "../context/NotificationContext";

// Signs out here and in every other tab. If the server can't be reached the
// session is still valid, so the app stays signed in and says so; a 401 means
// it had already ended, which the client has already reported.
export function useLogout() {
    const { error } = useNotification();
    const [busy, setBusy] = useState(false);

    const logOut = async () => {
        setBusy(true);
        try {
            await logout();
            reportLoggedOut();
        } catch (err) {
            if (!isUnauthorizedError(err)) error(`Couldn't sign out: ${getApiErrorMessage(err, "request failed")}`);
            setBusy(false);
        }
    };

    return { logOut, busy };
}
