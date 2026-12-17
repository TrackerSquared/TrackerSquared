import { useState } from "react";
import { ChevronRightIcon } from "../../ui/icons";

// Where a value sits in the document: object keys and array indexes.
export type JsonPath = (string | number)[];

// Objects and arrays this deep or shallower start open.
const OPEN_DEPTH = 2;
// Longer arrays and objects show this many children until asked for the rest.
const CHILD_LIMIT = 100;

interface JsonTreeProps {
    value: unknown;
}

// A tracker's JSON response as a tree that opens and closes, as the server
// received it. Keys are shown as they are, so dots and spaces stay visible.
export function JsonTree({ value }: JsonTreeProps) {
    return (
        <div className="font-mono text-xs leading-5">
            <JsonNode name={null} value={value} path={[]} />
        </div>
    );
}

interface JsonNodeProps {
    // The key or index this value is under, or null for the top.
    name: string | number | null;
    value: unknown;
    path: JsonPath;
}

function JsonNode({ name, value, path }: JsonNodeProps) {
    const isArray = Array.isArray(value);
    const isObject = value !== null && typeof value === "object";
    const [open, setOpen] = useState(path.length < OPEN_DEPTH);
    const [showAll, setShowAll] = useState(false);

    const label = name === null ? null : <KeyLabel name={name} />;
    if (!isObject) {
        return (
            <div className="flex gap-1.5 pl-5 min-w-0">
                {label}
                <Leaf value={value} />
            </div>
        );
    }

    const entries: [string | number, unknown][] = isArray
        ? (value as unknown[]).map((v, i) => [i, v])
        : Object.entries(value as Record<string, unknown>);
    const shown = showAll ? entries : entries.slice(0, CHILD_LIMIT);
    const summary = isArray
        ? `[${entries.length} ${entries.length === 1 ? "item" : "items"}]`
        : `{${entries.length} ${entries.length === 1 ? "key" : "keys"}}`;

    return (
        <div className="min-w-0">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="flex items-center gap-1.5 w-full text-left rounded hover:bg-muted cursor-pointer"
            >
                <ChevronRightIcon className={`w-3.5 h-3.5 shrink-0 text-fg-subtle transition-transform ${open ? "rotate-90" : ""}`} />
                {label}
                <span className="text-fg-subtle">{summary}</span>
            </button>
            {open && entries.length > 0 && (
                <div className="ml-[7px] pl-2 border-l border-line">
                    {shown.map(([key, child]) => (
                        <JsonNode key={key} name={key} value={child} path={[...path, key]} />
                    ))}
                    {shown.length < entries.length && (
                        <button
                            type="button"
                            onClick={() => setShowAll(true)}
                            className="pl-5 text-accent-fg hover:text-accent-strong font-semibold cursor-pointer"
                        >
                            Show {entries.length - shown.length} more
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

function KeyLabel({ name }: { name: string | number }) {
    return <span className={`shrink-0 ${typeof name === "number" ? "text-fg-subtle" : "text-fg-secondary"}`}>{name}:</span>;
}

function Leaf({ value }: { value: unknown }) {
    if (value === null) return <span className="italic text-fg-subtle">null</span>;
    if (typeof value === "string") return <span className="text-success-fg break-all">"{value}"</span>;
    if (typeof value === "number") return <span className="text-accent-fg">{String(value)}</span>;
    if (typeof value === "boolean") return <span className="text-warning-fg">{String(value)}</span>;
    return <span className="text-fg">{String(value)}</span>;
}
