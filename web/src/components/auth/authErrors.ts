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

// What a failed password change says. A wrong current password comes back as
// a 400 (not 401, so it doesn't end the session) with this exact text; any
// other 400 is about the new password, and its text says what's wrong.
const WRONG_CURRENT_PASSWORD = "password incorrect";

export function changePasswordErrorMessage(err: unknown): string {
    const message = getApiErrorMessage(err, "Couldn't change the password.");
    if (isAxiosError(err) && err.response?.status === 400 && message === WRONG_CURRENT_PASSWORD) {
        return "Your current password is wrong.";
    }
    return message;
}
