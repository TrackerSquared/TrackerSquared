import { useCallback, useState } from "react"
import { createUserscriptKey } from "../api/apiKeys"
import { getApiErrorMessage } from "../api/client"
import { apiKeysChanged } from "../api/invalidation"
import { getUserscriptDownloadUrl, type UserscriptUrlParams } from "../api/userscripts"
import { useNotification } from "../context/NotificationContext"
import { useSettings } from "../context/SettingsContext"
import { USERSCRIPT_SKIP_MODAL_KEY } from "../utils/userscriptParams"
import { effectiveUserscriptParams, loadUserscriptOverrides, userscriptKey } from "../utils/userscriptParams"

interface UserscriptInstallOptions {
    // The settings to bake into a tracker's download. Defaults to the user's
    // defaults plus any per-tracker override; the Userscripts panel also falls
    // back to what the installed script reports.
    paramsFor?: (slug: string) => UserscriptUrlParams
}

// Installing a tracker's userscript from anywhere in the app. Every install or
// copied link gets its own key, made just before, so one device's script can be
// revoked without touching the others. Shows the install help drawer first
// unless it was dismissed.
export function useUserscriptInstall(options: UserscriptInstallOptions = {}) {
    const { settings } = useSettings()
    const notify = useNotification()
    const [target, setTarget] = useState<{ slug: string; name: string } | null>(null)
    // The tracker whose key is being made, for button spinners.
    const [busySlug, setBusySlug] = useState<string | null>(null)

    const customParamsFor = options.paramsFor
    const paramsFor = useCallback(
        (slug: string): UserscriptUrlParams => {
            if (customParamsFor) return customParamsFor(slug)
            const override = loadUserscriptOverrides()[userscriptKey(slug)]
            const { cooldown, notifs, retries, backoff } = effectiveUserscriptParams(settings, override)
            return { cooldown, notifs, retries, backoff }
        },
        [settings, customParamsFor]
    )

    // Makes a key for one install and returns its link, or null after telling
    // the user why it couldn't.
    const newInstallUrl = useCallback(
        async (slug: string): Promise<string | null> => {
            setBusySlug(slug)
            try {
                const { key } = await createUserscriptKey(slug)
                void apiKeysChanged()
                return getUserscriptDownloadUrl(slug, key, paramsFor(slug))
            } catch (err) {
                notify.error(`Couldn't create a key for this install: ${getApiErrorMessage(err)}`)
                return null
            } finally {
                setBusySlug(null)
            }
        },
        [paramsFor, notify]
    )

    // Straight to the download, which the userscript manager picks up.
    // Resolves true once it's on its way.
    const go = useCallback(
        async (slug: string): Promise<boolean> => {
            const url = await newInstallUrl(slug)
            if (!url) return false
            window.location.assign(url)
            return true
        },
        [newInstallUrl]
    )

    // The full link for installing in another browser. It carries a live key.
    const copyUrl = useCallback(
        async (slug: string): Promise<boolean> => {
            const url = await newInstallUrl(slug)
            if (!url) return false
            try {
                await navigator.clipboard.writeText(`${window.location.origin}${url}`)
                return true
            } catch {
                // The key was made but never handed out. After a day unused
                // it's flagged and can be cleared from Settings → Account.
                notify.error("Couldn't copy the link to the clipboard.")
                return false
            }
        },
        [newInstallUrl, notify]
    )

    const install = useCallback(
        (slug: string, name: string) => {
            try {
                if (localStorage.getItem(USERSCRIPT_SKIP_MODAL_KEY) === "true") {
                    void go(slug)
                    return
                }
            } catch {
                // Storage unavailable: fall through to the help drawer.
            }
            setTarget({ slug, name })
        },
        [go]
    )

    // Opens the help drawer even if the user chose to skip it on install.
    const showHelp = useCallback((slug: string, name: string) => setTarget({ slug, name }), [])

    // Spread onto <UserscriptDrawer />.
    const drawerProps = {
        isOpen: target !== null,
        onClose: () => setTarget(null),
        trackerName: target?.name ?? "",
        slug: target?.slug,
        onInstall: () => (target ? go(target.slug) : Promise.resolve(false)),
        busy: target !== null && busySlug === target.slug,
    }

    return { install, go, copyUrl, busySlug, showHelp, drawerProps }
}
