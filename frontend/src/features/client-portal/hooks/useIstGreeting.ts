import { useEffect, useMemo, useState } from "react";
import {
  getIstGreeting,
  getMsUntilNextIstBoundary,
  type IstGreetingInfo,
} from "../utils/istGreeting.utils.ts";

/**
 * React hook that returns an automatic, reactive IST-based greeting.
 * Refreshes automatically when the IST time period boundary is crossed,
 * and cleans up timers on unmount.
 */
export function useIstGreeting(clientName?: string | null): IstGreetingInfo {
  const [currentDate, setCurrentDate] = useState(() => new Date());

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const scheduleNextUpdate = () => {
      const ms = getMsUntilNextIstBoundary();
      // Cap at 24 hours to avoid 32-bit integer overflow in setTimeout
      const safeMs = Math.min(ms, 86400000);

      timerId = setTimeout(() => {
        setCurrentDate(new Date());
        scheduleNextUpdate();
      }, safeMs);
    };

    scheduleNextUpdate();

    return () => {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    };
  }, []);

  return useMemo(
    () => getIstGreeting(clientName, currentDate),
    [clientName, currentDate]
  );
}
