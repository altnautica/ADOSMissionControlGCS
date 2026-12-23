/**
 * The programs written on the script page, one per aircraft. The aircraft
 * keeps only the logic conditions a program turned into, so its text and the
 * slots it went to are kept in this browser.
 *
 * @module lib/inav/script-store
 * @license GPL-3.0-only
 */

import { get, set } from "idb-keyval";
import type { PlacedCondition } from "./lc-placement";

export interface StoredScript {
  source: string;
  /** What the last saved version put on the aircraft. */
  placed: readonly PlacedCondition[];
}

const key = (droneId: string) => `inav-script:${droneId}`;

export async function loadScript(droneId: string): Promise<StoredScript | null> {
  return (await get<StoredScript>(key(droneId))) ?? null;
}

export async function saveScript(droneId: string, script: StoredScript): Promise<void> {
  await set(key(droneId), script);
}
