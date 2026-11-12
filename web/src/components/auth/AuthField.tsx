import type { ChangeEvent } from "react";
import { INPUT_CLASS } from "../ui/formStyles";
import { SecretInput } from "../../ui/tracker-settings/SecretInput";

interface AuthFieldProps {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    // Tells password managers what the field is: "username", "current-password" or "new-password".
    autoComplete: "username" | "current-password" | "new-password";
    autoFocus?: boolean;
    // Shown but not editable, e.g. the signed-in username when changing the password.
    readOnly?: boolean;
}

// One labelled field in the sign-in, setup and change password forms.
// Password fields get the show/hide button from SecretInput.
export function AuthField({ id, label, value, onChange, autoComplete, autoFocus, readOnly }: AuthFieldProps) {
    const handleChange = (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value);
    return (
        <div className="space-y-1">
            <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {label}
            </label>
            {autoComplete === "username" ? (
                <input
                    id={id}
                    name={id}
                    type="text"
                    value={value}
                    onChange={handleChange}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoFocus={autoFocus}
                    readOnly={readOnly}
                    className={`${INPUT_CLASS} read-only:bg-slate-50 dark:read-only:bg-slate-800/50 read-only:text-slate-500 dark:read-only:text-slate-400 read-only:cursor-default`}
                />
            ) : (
                <SecretInput id={id} name={id} value={value} onChange={handleChange} autoComplete={autoComplete} autoFocus={autoFocus} />
            )}
        </div>
    );
}
