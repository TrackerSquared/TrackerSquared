import { useCallback, useState } from "react"
import { getUserscriptDownloadUrl } from "../api/userscripts"
import { useSettings } from "../context/SettingsContext"
import { USERSCRIPT_SKIP_MODAL_KEY } from "../utils/userscriptParams"
import {
    effectiveUserscriptParams,
    loadUserscriptOverrides,
    userscriptKey,
    type UserscriptParams,
} from "../utils/userscriptParams"

// Installing a tracker's userscript from anywhere in the app, with the user's
// userscript settings (defaults plus any per-tracker override) baked into the
// download. Shows the install help drawer first unless it was dismissed.
export function useUserscriptInstall() {
    const { settings } = useSettings()
    const [target, setTarget] = useState<{ slug: string; name: string } | null>(null)

    const paramsFor = useCallback(
        (slug: string): UserscriptParams => {
            const override = loadUserscriptOverrides()[userscriptKey(slug)]
            const { cooldown, notifs, retries, backoff } = effectiveUserscriptParams(settings, override)
            return { cooldown, notifs, retries, backoff }
        },
        [settings]
    )

    const installUrl = useCallback((slug: string) => getUserscriptDownloadUrl(slug, paramsFor(slug)), [paramsFor])

    const install = useCallback(
        (slug: string, name: string) => {
            try {
                if (localStorage.getItem(USERSCRIPT_SKIP_MODAL_KEY) === "true") {
                    window.location.assign(installUrl(slug))
                    return
                }
            } catch {
                // Storage unavailable: fall through to the help drawer.
            }
            setTarget({ slug, name })
        },
        [installUrl]
    )

    // Opens the help drawer even if the user chose to skip it on install.
    const showHelp = useCallback((slug: string, name: string) => setTarget({ slug, name }), [])

    // Spread onto <UserscriptDrawer />.
    const drawerProps = {
        isOpen: target !== null,
        onClose: () => setTarget(null),
        trackerName: target?.name ?? "",
        slug: target?.slug,
        params: target ? paramsFor(target.slug) : undefined,
    }

    return { install, installUrl, showHelp, drawerProps }
}
