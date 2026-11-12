import { useState, type FormEvent } from "react";
import { createUser, login } from "../../api/auth";
import { getApiErrorMessage, isAxiosError } from "../../api/client";
import { reportLoggedIn } from "../../lib/authState";
import { useNewPassword } from "../../hooks/useNewPassword";
import { HELP_CLASS } from "../ui/formStyles";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { AuthField } from "./AuthField";
import { NewPasswordFields } from "./NewPasswordFields";

// Where a new install goes once its account exists: the welcome wizard.
const FIRST_PAGE = "/welcome";

interface SetupFormProps {
    // Setup can't finish here, but signing in can: the account was created
    // elsewhere in the meantime (409), or the follow-up login failed. The
    // message says which.
    onUseLogin: (username: string, message: string) => void;
}

// First run: creates the one account, then signs in with it, since creating
// it doesn't start a session.
export function SetupForm({ onUseLogin }: SetupFormProps) {
    const [username, setUsername] = useState("");
    const newPassword = useNewPassword();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        const problem = !username ? "Choose a username." : newPassword.problem();
        if (problem) {
            setError(problem);
            return;
        }
        setBusy(true);
        try {
            await createUser(username, newPassword.password);
        } catch (err) {
            setBusy(false);
            if (isAxiosError(err) && err.response?.status === 409) {
                onUseLogin("", "An account has already been set up. Sign in with it.");
            } else {
                setError(getApiErrorMessage(err, "Couldn't create the account."));
            }
            return;
        }
        try {
            await login(username, newPassword.password);
        } catch {
            onUseLogin(username, "Your account was created. Sign in to continue.");
            return;
        }
        // The router mounts after this and reads the new URL.
        window.history.replaceState(null, "", FIRST_PAGE);
        reportLoggedIn();
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Create your account</h2>
                <p className={HELP_CLASS}>Tracker Squared has one account. You'll sign in with it from now on.</p>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <AuthField id="username" label="Username" value={username} onChange={setUsername} autoComplete="username" autoFocus />
            <NewPasswordFields value={newPassword} />
            <Button variant="primary" type="submit" busy={busy} className="w-full justify-center">
                Create account
            </Button>
        </form>
    );
}
