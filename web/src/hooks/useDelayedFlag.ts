import { useEffect, useRef, useState } from "react"

// For loading indicators: true only once `active` has lasted longer than
// `delayMs`, so fast requests never show a spinner. Once shown, it stays for at
// least `minVisibleMs`, so a slow-ish request doesn't make it blink.
export function useDelayedFlag(active: boolean, delayMs = 300, minVisibleMs = 400): boolean {
    const [visible, setVisible] = useState(false)
    const shownAtRef = useRef<number | null>(null)

    useEffect(() => {
        if (active) {
            const timer = setTimeout(() => {
                shownAtRef.current = Date.now()
                setVisible(true)
            }, delayMs)
            return () => clearTimeout(timer)
        }
        if (shownAtRef.current === null) return
        const remaining = Math.max(0, minVisibleMs - (Date.now() - shownAtRef.current))
        const timer = setTimeout(() => {
            shownAtRef.current = null
            setVisible(false)
        }, remaining)
        return () => clearTimeout(timer)
    }, [active, delayMs, minVisibleMs])

    return visible
}
