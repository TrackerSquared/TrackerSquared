// The app's repeated icons, one drawing each. Size and colour come from
// className (16px and the text colour unless set). Icons used in only one
// place can stay inline where they're used.

export interface IconProps {
    className?: string;
    strokeWidth?: number;
}

// An outline icon drawn with one stroked path (Heroicons style).
function Outline({ d, className = "w-4 h-4", strokeWidth = 2 }: IconProps & { d: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={strokeWidth} stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d={d} />
        </svg>
    );
}

// Circular arrows: reloads what the app already has from its own server.
export function RefreshIcon(p: IconProps) {
    return <Outline {...p} d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />;
}
export function PlusIcon(p: IconProps) {
    return <Outline {...p} strokeWidth={p.strokeWidth ?? 2.2} d="M12 4.5v15m7.5-7.5h-15" />;
}
export function CheckIcon(p: IconProps) {
    return <Outline {...p} strokeWidth={p.strokeWidth ?? 2.5} d="m4.5 12.75 6 6 9-13.5" />;
}
export function XIcon(p: IconProps) {
    return <Outline {...p} d="M6 18 18 6M6 6l12 12" />;
}
export function ChevronDownIcon(p: IconProps) {
    return <Outline {...p} d="m19.5 8.25-7.5 7.5-7.5-7.5" />;
}
export function ChevronRightIcon(p: IconProps) {
    return <Outline {...p} d="m8.25 4.5 7.5 7.5-7.5 7.5" />;
}
export function ChevronUpIcon(p: IconProps) {
    return <Outline {...p} d="m4.5 15.75 7.5-7.5 7.5 7.5" />;
}
export function PencilIcon(p: IconProps) {
    return <Outline {...p} d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />;
}
export function LinkIcon(p: IconProps) {
    return <Outline {...p} d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />;
}
export function TrashIcon(p: IconProps) {
    return <Outline {...p} d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />;
}
export function WarningIcon(p: IconProps) {
    return <Outline {...p} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />;
}
export function ClockIcon(p: IconProps) {
    return <Outline {...p} d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />;
}
export function SearchIcon(p: IconProps) {
    return <Outline {...p} d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />;
}

// The loading spinner. Spins by itself; colour follows the text.
export function SpinnerIcon({ className = "w-4 h-4" }: Pick<IconProps, "className">) {
    return (
        <svg className={`${className} animate-spin`} fill="none" viewBox="0 0 24 24" aria-hidden>
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
    );
}

// A cloud with a down arrow: fetching new data from the trackers. Kept apart
// from the circular arrows, which only reload what the app already has.
export function SyncIcon({ className = "w-4 h-4" }: Pick<IconProps, "className">) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M6.5 20q-2.275 0-3.887-1.575T1 14.575q0-1.95 1.175-3.475T5.25 9.15q.425-1.8 2.125-3.425T11 4.1q.825 0 1.413.588T13 6.1v6.05l1.6-1.55L16 12l-4 4l-4-4l1.4-1.4l1.6 1.55V6.1q-1.9.35-2.95 1.838T7 11h-.5q-1.45 0-2.475 1.025T3 14.5t1.025 2.475T6.5 18h12q1.05 0 1.775-.725T21 15.5t-.725-1.775T18.5 13H17v-2q0-1.2-.55-2.238T15 7V4.675q1.85.875 2.925 2.588T19 11q1.725.2 2.863 1.488T23 15.5q0 1.875-1.312 3.188T18.5 20zm5.5-8.95" />
        </svg>
    );
}
