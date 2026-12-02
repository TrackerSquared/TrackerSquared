import type { ReactNode } from "react";
import { SettingRow } from "./SettingRow";

// How saving a server setting is going.
export type FieldState = { kind: "saving" | "saved" | "error"; message?: string };

interface ServerSettingRowProps {
    label: string;
    help: string;
    state?: FieldState;
    // Undefined when the defaults couldn't be loaded; Reset is then always offered.
    isDefault?: boolean;
    defaultLabel?: string;
    onReset: () => void;
    children: ReactNode;
}

// A SettingRow for a setting stored on the server, with its save state and a
// Reset link.
export function ServerSettingRow({ label, help, state, isDefault, defaultLabel, onReset, children }: ServerSettingRowProps) {
    return (
        <SettingRow
            label={label}
            help={help}
            error={state?.kind === "error" ? state.message : undefined}
            status={
                <span className="flex items-center gap-3 text-2xs font-semibold">
                    {state?.kind === "saving" && <span className="text-fg-subtle">Saving...</span>}
                    {state?.kind === "saved" && <span className="text-success-fg">{state.message ?? "Saved"}</span>}
                    {!state && isDefault && <span className="text-fg-subtle font-medium">Default</span>}
                    {isDefault !== true && (
                        <button
                            type="button"
                            onClick={onReset}
                            disabled={state?.kind === "saving"}
                            className="text-fg-muted hover:text-accent-fg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            title="Go back to the server's default"
                        >
                            Reset{defaultLabel ? ` to ${defaultLabel}` : ""}
                        </button>
                    )}
                </span>
            }
        >
            {children}
        </SettingRow>
    );
}
