import { useState } from "react";

// A new password typed twice, for first-run setup and changing the password.
// Matching is the only check made here: length and other rules are the
// server's, and its message is shown when it refuses.
export function useNewPassword() {
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");

    return {
        password,
        setPassword,
        confirm,
        setConfirm,
        // Why the pair can't be submitted yet, or null when it can.
        problem: (): string | null => {
            if (!password) return "Enter a new password.";
            if (password !== confirm) return "The passwords don't match.";
            return null;
        },
        reset: () => {
            setPassword("");
            setConfirm("");
        },
    };
}

export type NewPassword = ReturnType<typeof useNewPassword>;
