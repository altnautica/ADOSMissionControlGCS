"use client";

/**
 * @module fc/workbench/ArmedFields
 * @description The fields of one card. Frame geometry is locked while the
 * vehicle may be armed; the card says so once, and every locked field in it
 * refers to that sentence.
 * @license GPL-3.0-only
 */

import { createContext, useContext, useId, type ReactNode } from "react";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { isFrameGeometryParam } from "@/lib/fc/frame-geometry-params";
import type { PageField } from "./use-page-fields";

const ReasonId = createContext<string | undefined>(undefined);

/** The element that says why fields are locked; undefined where no card says it. */
export const useLockReasonId = () => useContext(ReasonId);

export function ArmedFields({ fields, children }: { fields: readonly PageField[]; children: ReactNode }) {
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const id = useId();
  const locked = isHardBlocked && fields.some((f) => isFrameGeometryParam(f.param));
  return (
    <ReasonId value={locked ? id : undefined}>
      {locked && <p id={id} className="mb-2 text-xs text-status-warning">{hardBlockMessage}</p>}
      {children}
    </ReasonId>
  );
}
