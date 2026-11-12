import { getApiErrorMessage, isAxiosError } from "../../api/client.ts";

// What a failed login says. The server's own text ("bad credentials",
// "Too Many Requests") is written for logs, so the common cases get plainer
// wording; anything else (a 400, the server being down) shows what it sent.
export function loginErrorMessage(err: unknown): string {
    if (isAxiosError(err)) {
        switch (err.response?.status) {
            case 401:
                return "Wrong username or password.";
            case 429:
                return "Too many attempts. Wait a few seconds and try again.";
        }
    }
    return getApiErrorMessage(err, "Couldn't sign in.");
}
