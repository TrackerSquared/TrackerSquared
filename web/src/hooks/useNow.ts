import { useEffect, useState } from "react";

// The current time, updated every `intervalMs`, for countdowns and ages that
// should stay right while the page is open.
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
