// Settings → Account, where the user menu leads.
export const ACCOUNT_SETTINGS_PATH = "/settings?tab=account";

// The signed-in user's first letter in a circle, standing in for an avatar.
export function UserInitial({ username }: { username?: string }) {
  return (
    <span
      aria-hidden
      className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold uppercase"
    >
      {username?.charAt(0) ?? ""}
    </span>
  );
}
