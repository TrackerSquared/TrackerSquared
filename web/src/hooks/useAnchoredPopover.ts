import { useEffect, useLayoutEffect, useRef, useState } from "react"

// Open/close state and placement for a small panel anchored under a button.
// The panel is meant to be portalled to <body>, so it's positioned with fixed
// coordinates and can't be clipped by overflow-hidden containers. It closes on
// an outside click, Escape, scroll or resize.
//
// With side "above", `top` is the button's top edge, so the caller shifts the
// panel up by its own height (translateY(-100%)). Used for buttons near the
// bottom of the screen.
export function useAnchoredPopover(
    panelWidth: number,
    align: "left" | "right" = "left",
    side: "below" | "above" = "below"
) {
    const [isOpen, setIsOpen] = useState(false)
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        if (!isOpen || !buttonRef.current) return
        const rect = buttonRef.current.getBoundingClientRect()
        const preferred = align === "left" ? rect.left : rect.right - panelWidth
        const left = Math.max(8, Math.min(preferred, window.innerWidth - panelWidth - 8))
        setPosition({ top: side === "below" ? rect.bottom + 6 : rect.top - 6, left })
    }, [isOpen, panelWidth, align, side])

    useEffect(() => {
        if (!isOpen) return
        const close = () => setIsOpen(false)
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node
            if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) close()
        }
        const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && close()
        document.addEventListener("pointerdown", onPointerDown)
        document.addEventListener("keydown", onKeyDown)
        window.addEventListener("scroll", close, true)
        window.addEventListener("resize", close)
        return () => {
            document.removeEventListener("pointerdown", onPointerDown)
            document.removeEventListener("keydown", onKeyDown)
            window.removeEventListener("scroll", close, true)
            window.removeEventListener("resize", close)
        }
    }, [isOpen])

    return {
        isOpen,
        toggle: () => setIsOpen((open) => !open),
        close: () => setIsOpen(false),
        // Only set once open, so callers render the panel when this is non-null.
        position: isOpen ? position : null,
        buttonRef,
        panelRef,
    }
}
