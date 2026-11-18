import type { ApiKey } from "../../../types/apiKeys";
import { isStaleUserscriptKey, keyIdleDays } from "../../../utils/apiKeys";
import { formatDate, formatRelativeTime } from "../../../utils/format";
import { describeUserAgent } from "../../../utils/userAgent";
import { ConfirmIconButton } from "../../common/ConfirmIconButton";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import { TrashIcon } from "../../ui/icons";
import { StatusChip } from "../../ui/StatusChip";

// Past this many, scopes are summarised as a count with the list on hover.
const MAX_SCOPE_CHIPS = 3;

interface ApiKeyRowProps {
    apiKey: ApiKey;
    // The current time, for whether the key has gone stale.
    now: number;
    onRevoke: (key: ApiKey) => Promise<void>;
}

export function ApiKeyRow({ apiKey: key, now, onRevoke }: ApiKeyRowProps) {
    const isUserscript = Boolean(key.tracker_slug);
    // Several installs of one tracker share a name, so the device tells them apart.
    const title = isUserscript ? describeUserAgent(key.device) : key.name;
    const thisBrowser = isUserscript && key.device === navigator.userAgent;
    const stale = isStaleUserscriptKey(key, now);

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
                    {thisBrowser && <span className={`${CHIP_CLASS} bg-accent-soft text-accent-fg ring-accent-line`}>This browser</span>}
                    {stale && (
                        <StatusChip tone="warn" title="The script was probably removed or reinstalled. Revoke the key if it's no longer needed.">
                            Not used in {keyIdleDays(key, now)} days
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
