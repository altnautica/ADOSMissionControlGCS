/**
 * @module plugins/config-read
 * @description Reads what a node has stored for one plugin and hands it to the
 * config cache, from which every surface takes the plugin's settings. Rejects
 * when the node cannot be read, so a caller can tell "nothing stored" from
 * "not known".
 * @license GPL-3.0-only
 */

import { loadDemo } from "@/lib/demo/load";
import { isDemoMode } from "@/lib/utils";
import { usePluginConfigCache } from "./config-cache";
import { pluginClientForReach, resolveNodeAgentReach } from "./node-agent-reach";

export async function readPluginConfig(droneId: string, pluginId: string): Promise<void> {
  let values: Record<string, unknown>;
  if (isDemoMode()) {
    const { readDemoExtensionConfig } = await loadDemo("extensionConfig");
    values = (await readDemoExtensionConfig(droneId, pluginId)).values;
  } else {
    const reach = resolveNodeAgentReach(droneId);
    if (!reach) throw new TypeError(`no LAN or ground-station path to ${droneId}`);
    values = await pluginClientForReach(reach).getConfig(pluginId);
  }
  usePluginConfigCache.getState().seed(droneId, pluginId, values);
}
