"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { marketOpen } from "../market-hours";

const MINUTE = 60_000;
/** The market counts as open for five minutes past the bell, so the closing price is picked up. */
const moving = () => marketOpen() || marketOpen(new Date(Date.now() - 5 * MINUTE));

/**
 * Loads something now and again every minute while the market is open and the page is in view.
 * `late` is set when the last check failed: what's shown is from `at`. `load` must not change
 * between renders.
 */
export function useEveryMinute<T>(load: () => Promise<T>): { data: T | null; at: number | null; late: boolean; failed: boolean; retry: () => void } {
  const [got, setGot] = useState<{ data: T; at: number } | null>(null);
  const [late, setLate] = useState(false);
  const last = useRef(0);
  const run = useCallback(() => {
    last.current = Date.now();
    load()
      .then((data) => {
        setGot({ data, at: Date.now() });
        setLate(false);
      })
      .catch(() => setLate(true));
  }, [load]);
  useEffect(() => {
    run();
    // Looks every few seconds, so coming back to the page after a while checks straight away.
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && moving() && Date.now() - last.current >= MINUTE) run();
    }, 5_000);
    return () => clearInterval(id);
  }, [run]);
  return { data: got?.data ?? null, at: got?.at ?? null, late, failed: late && !got, retry: run };
}
