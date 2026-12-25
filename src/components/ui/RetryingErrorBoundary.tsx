/**
 * @module RetryingErrorBoundary
 * @description A `SilentErrorBoundary` that tries its children again every
 * {@link BOUNDARY_RETRY_MS} after they threw. For parts that must come back on
 * their own once the reading that broke them has passed: the bridges that own
 * the vehicle links, and the cockpit's zones.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SilentErrorBoundary } from "./SilentErrorBoundary";

export const BOUNDARY_RETRY_MS = 5_000;

export function RetryingErrorBoundary({
  label,
  fallback,
  children,
}: {
  label: string;
  /** Rendered while the children are down. Defaults to nothing. */
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (failures === 0) return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), BOUNDARY_RETRY_MS);
    return () => clearTimeout(timer);
  }, [failures]);
  return (
    <SilentErrorBoundary
      label={label}
      fallback={fallback}
      resetKey={attempt}
      onError={() => setFailures((n) => n + 1)}
    >
      {children}
    </SilentErrorBoundary>
  );
}
