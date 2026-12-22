"use client";

/**
 * @module fc/security/signing/SigningError
 * @description Why the last signing action did not finish.
 * @license GPL-3.0-only
 */

import { AlertTriangle } from "lucide-react";

export function SigningError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
      <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
      <span>{message}</span>
    </p>
  );
}
