/**
 * @module video-wall/use-tick-derived
 * @description A value read from the live stores once a second, which renders
 * the caller only when it changed. Telemetry arrives many times a second for
 * every drone; read this way it costs one derivation per tile per second and no
 * render at all while the figures on screen stay the same.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { subscribeToClock, useClockStore } from "@/stores/clock-store";

/** `derive` may read any store with `getState()` and the wall clock. */
export function useTickDerived<T>(derive: () => T, same: (a: T, b: T) => boolean): T {
  const last = useRef<{ value: T } | null>(null);
  useEffect(() => subscribeToClock(), []);
  return useClockStore(() => {
    const value = derive();
    if (last.current === null || !same(last.current.value, value)) last.current = { value };
    return last.current.value;
  });
}
