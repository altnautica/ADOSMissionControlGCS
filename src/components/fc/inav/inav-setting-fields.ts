/**
 * @module fc/inav/inav-setting-fields
 * @description iNav's named settings on a link that carries them.
 * @license GPL-3.0-only
 */

import type { DroneProtocol, SettingsCapability } from "@/lib/protocol/types";

/** Whether the link carries iNav's name-based settings. */
export const inavSettingsSupported = (p: DroneProtocol): boolean => !!p.facets.inav?.settings;

/** The link's iNav settings surface; throws on a link without one. */
export function inavSettings(p: DroneProtocol): SettingsCapability {
  const settings = p.facets.inav?.settings;
  if (!settings) throw new Error("iNav settings are not available on this connection");
  return settings;
}
