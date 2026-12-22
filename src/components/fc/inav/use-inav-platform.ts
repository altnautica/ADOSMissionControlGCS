"use client";

import { useEffect, useState } from "react";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { withLinkLock } from "@/lib/protocol/link-lock";

/** The platform type in the connected iNav mixer, or null while unknown. */
export function useInavPlatformType(): number | null {
  const protocol = useDroneManager(selectSelectedProtocol);
  const [platformType, setPlatformType] = useState<number | null>(null);
  useEffect(() => {
    const inav = protocol?.facets.inav;
    if (!protocol || !inav) return;
    let current = true;
    void withLinkLock(protocol, async () => {
      try {
        const { platformType: type } = await inav.getMixerConfig();
        if (current) setPlatformType(type);
      } catch {
        // Unknown platform: the page shows without the vehicle-type note.
      }
    }, () => current);
    return () => { current = false; };
  }, [protocol]);
  return platformType;
}
