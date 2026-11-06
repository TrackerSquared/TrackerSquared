import type { ReactNode } from "react";
import { IntegrationLogo } from "../ui/IntegrationLogo";
import { ChevronDownIcon } from "../ui/icons";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { buttonClass } from "../ui/buttonStyles";
import { Card } from "../ui/Card";
import { StatusChip } from "../ui/StatusChip";
import { Collapse } from "../common/Disclosure";

export interface IntegrationState {
    loading: boolean;
    configured: boolean;
    // null while unknown, so the chip doesn't claim either way.
    connected: boolean | null;
    url?: string;
    errorMessage: string | null;
}

interface IntegrationCardProps {
    logo: "prowlarr" | "qui";
    name: string;
    // Shown under the name until a URL is saved.
    description: string;
    state: IntegrationState;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    // The settings form, shown when the card is open.
    children: ReactNode;
}

function statusChip({ loading, configured, connected }: IntegrationState) {
    if (loading) return <StatusChip tone="neutral" dot={false}>Checking...</StatusChip>;
    if (!configured) return <StatusChip tone="neutral" dot={false}>Not set up</StatusChip>;
    if (connected) return <StatusChip tone="ok">Connected</StatusChip>;
    return <StatusChip tone="error">Unreachable</StatusChip>;
}

// One external service: its status in the header, which opens its settings.
export function IntegrationCard({ logo, name, description, state, open, onOpenChange, children }: IntegrationCardProps) {
    const toggle = () => onOpenChange(!open);
    const showError = state.configured && state.errorMessage && !open;

    return (
        <Card className="overflow-hidden">
            <div
                role="button"
                tabIndex={0}
                aria-expanded={open}
                onClick={toggle}
                onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        toggle();
                    }
                }}
                className="group p-5 sm:p-6 cursor-pointer select-none hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <IntegrationLogo name={logo} size="md" />
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">{name}</h3>
                                {statusChip(state)}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                {state.url ? <span className="font-mono">{state.url}</span> : description}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                        {state.connected && state.url && (
                            <a
                                href={state.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className={buttonClass("secondary", "sm")}
                            >
                                Open {name} ↗
                            </a>
                        )}
                        <ChevronDownIcon
                            className={`w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                            strokeWidth={2.5}
                        />
                    </div>
                </div>

                {showError && (
                    <div onClick={(e) => e.stopPropagation()} className="mt-4 cursor-default">
                        <Alert
                            tone="error"
                            title={`Can't reach ${name}`}
                            action={
                                <Button size="sm" onClick={() => onOpenChange(true)}>
                                    Edit settings
                                </Button>
                            }
                        >
                            {state.errorMessage}. Check that {name} is running and the API key is right.
                        </Alert>
                    </div>
                )}
            </div>

            <Collapse open={open}>{children}</Collapse>
        </Card>
    );
}
