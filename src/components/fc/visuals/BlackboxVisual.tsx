"use client";

/**
 * @module fc/visuals/BlackboxVisual
 * @description The flight log storage the board has: how full it is, with the
 * download and the erase.
 * @license GPL-3.0-only
 */

import { BlackboxStorage } from "@/components/fc/comms/BlackboxStorage";
import type { FcVisualProps } from "./types";
import { firstOf } from "./VisualFrame";

export function BlackboxVisual({ values }: FcVisualProps) {
  return (
    <div className="flex h-full flex-col justify-center">
      <BlackboxStorage device={firstOf(values, "BF_BLACKBOX_DEVICE", "blackbox_device")?.value ?? 0} />
    </div>
  );
}
