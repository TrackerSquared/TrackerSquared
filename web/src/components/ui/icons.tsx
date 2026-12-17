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
// A calendar page: picks a custom date range.
export function CalendarIcon(p: IconProps) {
    return <Outline {...p} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 9v7.5" />;
}
export function ChevronDownIcon(p: IconProps) {
    return <Outline {...p} d="m19.5 8.25-7.5 7.5-7.5-7.5" />;
}
export function ChevronLeftIcon(p: IconProps) {
    return <Outline {...p} d="M15.75 19.5 8.25 12l7.5-7.5" />;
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
// Arrow leaving a box: the link opens an external site in a new tab.
export function ExternalLinkIcon(p: IconProps) {
    return <Outline {...p} d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />;
}
// Two stacked squares: copy to the clipboard.
export function CopyIcon(p: IconProps) {
    return <Outline {...p} d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6" />;
}
// An arrow into a tray: download a file.
export function DownloadIcon(p: IconProps) {
    return <Outline {...p} d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />;
}
export function TrashIcon(p: IconProps) {
    return <Outline {...p} d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />;
}
export function WarningIcon(p: IconProps) {
    return <Outline {...p} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />;
}
// A play triangle: runs a scheduled job now.
export function PlayIcon(p: IconProps) {
    return <Outline {...p} d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />;
}
// Angle brackets: code, and a tracker's raw API response.
export function CodeBracketIcon(p: IconProps) {
    return <Outline {...p} d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />;
}
export function ClockIcon(p: IconProps) {
    return <Outline {...p} d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />;
}
export function SearchIcon(p: IconProps) {
    return <Outline {...p} d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />;
}

// A cog: settings, and automations on the Jobs tab.
export function CogIcon(p: IconProps) {
    return <Outline {...p} d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.6 6.6 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />;
}
// Three sliders: options for how something is shown.
export function SlidersIcon(p: IconProps) {
    return <Outline {...p} d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />;
}
// Three rings: targets.
export function TargetIcon(p: IconProps) {
    return <Outline {...p} d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />;
}

// Arrow up: upload. The same drawing as the upload stat cards.
export function UploadArrowIcon(p: IconProps) {
    return <Outline {...p} d="M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18" />;
}
// Stacked discs: buffer, as on the tracker page and dashboard.
export function BufferIcon(p: IconProps) {
    return <Outline {...p} d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />;
}
// A stack of coins: bonus points. A filled drawing (MingCute coin-2-line),
// so strokeWidth doesn't apply.
export function CoinIcon({ className = "w-4 h-4" }: Pick<IconProps, "className">) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M3 7.5h1l-.995-.102c.043-.42.023-.49.195-.909c.623-1.514 2.427-2.351 3.89-2.804c3.148-.976 7.311-.946 10.411.2c1.292.477 2.745 1.259 3.299 2.604c.172.419.152.489.195.909L20 7.5h1v10.051a2.85 2.85 0 0 1-.435 1.411c-.783 1.253-2.299 1.933-3.655 2.353c-3.376 1.046-8.308.983-11.49-.672c-.768-.4-1.519-.935-1.985-1.681A2.85 2.85 0 0 1 3 17.551Zm2 7.905v2.044a.9.9 0 0 0 .137.45c.78 1.251 3.524 1.823 4.856 1.983c2.381.287 5.496.113 7.664-1.015c.445-.231.933-.531 1.206-.968a.9.9 0 0 0 .137-.45v-2.044c-3.793 2.147-10.207 2.147-14 0m0-5v2.044a.9.9 0 0 0 .137.45c.78 1.251 3.524 1.823 4.856 1.983c2.381.287 5.496.113 7.664-1.015c.445-.231.933-.531 1.206-.968a.9.9 0 0 0 .137-.45v-2.044c-3.793 2.147-10.207 2.147-14 0m6.311-5.391a14.8 14.8 0 0 0-3.1.433c-.96.246-2.017.6-2.761 1.288c-1.014.938-.021 1.656.893 2.132c.427.223.88.395 1.339.537c2.617.811 6.019.811 8.636 0c.769-.238 2.296-.823 2.625-1.657c.284-.721-.786-1.354-1.286-1.614c-1.85-.963-4.294-1.2-6.346-1.119" />
        </svg>
    );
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
