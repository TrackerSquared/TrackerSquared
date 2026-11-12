import type { NewPassword } from "../../hooks/useNewPassword";
import { AuthField } from "./AuthField";

// The new password and its confirmation, as setup and change password show them.
export function NewPasswordFields({ value, idPrefix = "new" }: { value: NewPassword; idPrefix?: string }) {
    return (
        <>
            <AuthField
                id={`${idPrefix}-password`}
                label="New password"
                value={value.password}
                onChange={value.setPassword}
                autoComplete="new-password"
            />
            <AuthField
                id={`${idPrefix}-password-confirm`}
                label="Confirm new password"
                value={value.confirm}
                onChange={value.setConfirm}
                autoComplete="new-password"
            />
        </>
    );
}
