import { useCallback, useRef, useState } from "react";

// An element's content size (px), kept up to date as it resizes. Pass `ref`
// as the element's ref: being a callback ref, it follows the element even
// when it's swapped for another. `null` until first measured.
export function useElementSize<T extends Element>() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const observer = useRef<ResizeObserver | null>(null);

  const ref = useCallback((node: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!node) return;
    const measure = (width: number, height: number) =>
      setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
    const rect = node.getBoundingClientRect();
    measure(rect.width, rect.height);
    observer.current = new ResizeObserver(([entry]) => measure(entry.contentRect.width, entry.contentRect.height));
    observer.current.observe(node);
  }, []);

  return { ref, size };
}
