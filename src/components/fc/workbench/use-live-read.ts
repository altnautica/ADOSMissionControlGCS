"use client";

/**
 * @module fc/workbench/use-live-read
 * @description A reading the link only gives when asked: polled while the page
 * is open, one request at a time, and gone once it stops being current.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useIsFresh } from "@/stores/clock-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";

/** Wait after a failed request, so a slow link is not asked at the full rate. */
const RETRY_MS = 2000;

export function useLiveRead<T>(read: (protocol: DroneProtocol) => Promise<T>, everyMs = 1000): T | null {
  const protocol = useDroneManager(selectSelectedProtocol);
  const [sample, setSample] = useState<{ value: T; at: number; from: DroneProtocol } | null>(null);
  const latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    if (!protocol) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      let wait = everyMs;
      try {
        const value = await latest.current(protocol);
        if (!stopped) setSample({ value, at: Date.now(), from: protocol });
      } catch {
        // The last sample ages out by itself.
        wait = Math.max(RETRY_MS, everyMs);
      }
      if (!stopped) timer = setTimeout(() => void run(), wait);
    };
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [protocol, everyMs]);
  const fresh = useIsFresh(sample?.at);
  return sample && sample.from === protocol && fresh ? sample.value : null;
}
