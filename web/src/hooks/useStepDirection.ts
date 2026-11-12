import { useState } from "react";

// Which way a wizard last moved: +1 forward, -1 back. Worked out from the
// step's index, so it's right however the step changed (a button, the step
// indicator, or the browser's Back).
export function useStepDirection(index: number): number {
    const [prev, setPrev] = useState(index);
    const [direction, setDirection] = useState(1);
    if (index !== prev) {
        setPrev(index);
        setDirection(index > prev ? 1 : -1);
        return index > prev ? 1 : -1;
    }
    return direction;
}
