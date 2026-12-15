import type { ApiKey } from "../../../types/apiKeys";
import { keyFlagLabel, type KeyFlag, type KeyStatus } from "../../../utils/apiKeys";
import { formatDate, formatRelativeTime } from "../../../utils/format";
import { describeUserAgent } from "../../../utils/userAgent";
import { ConfirmIconButton } from "../../common/ConfirmIconButton";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import { TrashIcon } from "../../ui/icons";
import { StatusChip } from "../../ui/StatusChip";

// Past this many, scopes are summarised as a count with the list on hover.
const MAX_SCOPE_CHIPS = 3;

// What each flag's chip explains on hover.
const FLAG_HELP: Record<KeyFlag, string> = {
    replaced:
        "This browser's script now uses a newer key, and this one hasn't been used since it was made, so it was left behind by a reinstall. If it's a second device with the same browser that's just used less, keep it.",
    probably_replaced:
        "A newer install on the same kind of device has been used since this key last was, so this one was probably left behind by a reinstall. If it's a second device that's just used less, keep it.",
    never_used: "Made but never used: the install probably didn't finish. Revoke the key if it's no longer needed.",
    stale: "The script was probably removed or reinstalled. Revoke the key if it's no longer needed.",
};

interface ApiKeyRowProps {
    apiKey: ApiKey;
    status: KeyStatus;
    // The current time, for the flag's day count.
    now: number;
    onRevoke: (key: ApiKey) => Promise<void>;
}

export function ApiKeyRow({ apiKey: key, status, now, onRevoke }: ApiKeyRowProps) {
    const isUserscript = Boolean(key.tracker_slug);
    // Several installs of one tracker share a name, so the device tells them apart.
    const title = isUserscript ? describeUserAgent(key.device) : key.name;

    return (
        <li className="px-2 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex-1 min-w-48 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                    <span className="text-sm font-semibold text-fg truncate" title={isUserscript ? key.device : undefined}>
                        {title}
                    </span>
                    <span className="font-mono text-2xs text-fg-subtle" title="The start of the key">
                        {key.prefix}…
                    </span>
                    {status.thisBrowser && <span className={`${CHIP_CLASS} bg-accent-soft text-accent-fg ring-accent-line`}>This browser</span>}
                    {status.flag && (
                        <StatusChip tone="warn" title={FLAG_HELP[status.flag]}>
                            {keyFlagLabel(status.flag, key, now)}
                        </StatusChip>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-2xs text-fg-muted">
                    <span>Created {formatDate(key.created_at)}</span>
                    <span className="text-fg-faint">·</span>
                    <span title={key.last_used ? formatDate(key.last_used, true) : undefined}>
                        {key.last_used ? `Last used ${formatRelativeTime(key.last_used)}` : "Never used"}
                    </span>
                    {key.used_count > 0 && (
                        <>
                            <span className="text-fg-faint">·</span>
                            <span>
                                {key.used_count.toLocaleString()} {key.used_count === 1 ? "use" : "uses"}
                            </span>
                        </>
                    )}
                </div>
                {/* Every userscript key is ingest-only, which its group already says. */}
                {!isUserscript && <ScopeSummary scopes={key.scopes} />}
            </div>
            <ConfirmIconButton
                quiet
                size="sm"
                label={`Revoke ${title}`}
                confirmLabel="Click the tick to revoke this key"
                icon={<TrashIcon />}
                onConfirm={() => onRevoke(key)}
            />
        </li>
    );
}

function ScopeSummary({ scopes }: { scopes: string[] }) {
    const chip = `${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS} font-mono`;
    if (scopes.length > MAX_SCOPE_CHIPS) {
        return (
            <span className={chip} title={scopes.join("\n")}>
                {scopes.length} scopes
            </span>
        );
    }
    return (
        <div className="flex flex-wrap gap-1">
            {scopes.map((scope) => (
                <span key={scope} className={chip}>
                    {scope}
                </span>
            ))}
        </div>
    );
}
