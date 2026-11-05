import { useCallback, useState } from "react";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// State for an endless slider (see Slider.tsx) that moves one step at a
// time. `offset` counts steps taken, either way, without end; the content
// works out what's at each offset (e.g. sliderColumns). While `sliding`, the
// track animates one step towards the next offset, then the offset moves and
// the track snaps back, unanimated, showing the same thing.
export function useSlider() {
  const [offset, setOffset] = useState(0);
  const [sliding, setSliding] = useState<0 | 1 | -1>(0);

  const step = useCallback(
    (by: 1 | -1) => {
      if (sliding !== 0) return;
      if (reducedMotion()) setOffset((o) => o + by);
      else setSliding(by);
    },
    [sliding]
  );

  const onSlideEnd = useCallback(() => {
    setOffset((o) => o + sliding);
    setSliding(0);
  }, [sliding]);

  return {
    offset,
    sliding,
    next: useCallback(() => step(1), [step]),
    previous: useCallback(() => step(-1), [step]),
    onSlideEnd,
  };
}

export type SliderState = ReturnType<typeof useSlider>;
