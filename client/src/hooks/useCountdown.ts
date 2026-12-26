import { useCallback, useEffect, useState } from 'react';

export function useCountdown(initial = 60): { seconds: number; start: () => void } {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const start = useCallback((): void => {
    setSeconds(initial);
  }, [initial]);

  return { seconds, start };
}
