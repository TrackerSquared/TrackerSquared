import { useState, type FormEvent } from "react";
import { changePassword } from "../../api/auth";
import { useNewPassword } from "../../hooks/useNewPassword";
import { useNotification } from "../../context/NotificationContext";
import { AuthField } from "../auth/AuthField";
import { NewPasswordFields } from "../auth/NewPasswordFields";
import { changePasswordErrorMessage } from "../auth/authErrors";
import { Modal } from "../common/Modal";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";

interface ChangePasswordModalProps {
    isOpen: boolean;
    onClose: () => void;
    username: string;
}

export function ChangePasswordModal({ isOpen, onClose, username }: ChangePasswordModalProps) {
    const [busy, setBusy] = useState(false);
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            locked={busy}
            title="Change password"
            subtitle="Every other browser and device will be signed out."
        >
            {/* Only mounted while open, so each opening starts with empty fields */}
            <ChangePasswordForm username={username} onDone={onClose} onBusyChange={setBusy} />
        </Modal>
    );
}

function ChangePasswordForm({ username, onDone, onBusyChange }: { username: string; onDone: () => void; onBusyChange: (busy: boolean) => void }) {
    const { success } = useNotification();
    const [current, setCurrent] = useState("");
    const newPassword = useNewPassword();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const setWorking = (value: boolean) => {
        setBusy(value);
        onBusyChange(value);
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        const problem = !current ? "Enter your current password." : newPassword.problem();
        if (problem) {
            setError(problem);
            return;
        }
        setWorking(true);
        try {
            // The server sends this browser a new session cookie, so it stays
            // signed in with nothing else to do here.
            await changePassword(current, newPassword.password);
            setWorking(false);
            success("Password changed. Every other browser and device has been signed out.");
            onDone();
        } catch (err) {
            setError(changePasswordErrorMessage(err));
            setWorking(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            {/* The signed-in account, which also tells password managers whose password this is */}
            <AuthField id="username" label="Username" value={username} onChange={() => {}} autoComplete="username" readOnly />
            <AuthField id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
            <NewPasswordFields value={newPassword} />
            <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button onClick={onDone} disabled={busy}>
                    Cancel
                </Button>
                <Button variant="primary" type="submit" busy={busy}>
                    Change password
                </Button>
            </div>
        </form>
    );
}
