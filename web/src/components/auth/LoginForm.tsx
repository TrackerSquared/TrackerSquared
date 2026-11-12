import { useState, type FormEvent, type ReactNode } from "react";
import { login } from "../../api/auth";
import { reportLoggedIn } from "../../lib/authState";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { AuthField } from "./AuthField";
import { loginErrorMessage } from "./authErrors";

interface LoginFormProps {
    // Prefills the username, e.g. after setup when the follow-up login failed.
    initialUsername?: string;
    // A note above the fields, such as why the form is showing.
    notice?: ReactNode;
}

export function LoginForm({ initialUsername = "", notice }: LoginFormProps) {
    const [username, setUsername] = useState(initialUsername);
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        if (!username || !password) {
            setError("Enter your username and password.");
            return;
        }
        setBusy(true);
        try {
            await login(username, password);
            // Swaps this screen for the app, on the page that was asked for.
            reportLoggedIn();
        } catch (err) {
            setError(loginErrorMessage(err));
            setBusy(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Sign in</h2>
            </div>
            {notice}
            {error && <Alert tone="error">{error}</Alert>}
            <AuthField id="username" label="Username" value={username} onChange={setUsername} autoComplete="username" autoFocus={!initialUsername} />
            <AuthField id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus={Boolean(initialUsername)} />
            <Button variant="primary" type="submit" busy={busy} className="w-full justify-center">
                Sign in
            </Button>
        </form>
    );
}
