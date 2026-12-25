/**
 * @module mock/agent/client-config
 * @description The demo node's configuration surface, answering as an agent
 * does: every key of the schema with its default where the demo sets none,
 * secrets redacted, a set of changes judged whole before any is stored, and
 * the flight-affecting ones refused while the vehicle on screen is armed.
 * @license GPL-3.0-only
 */

import type { MacPinned, MacUnpinned, ServiceRestart, SupervisorRestart } from "@/lib/agent/agent-api.generated";
import { AgentArmedRefusal, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { flattenConfigSchema, numberProblem, type ConfigLeaf, type ConfigSchema } from "@/lib/agent/config-schema";
import { SWARM_MOTION_LOCKED, type ConfigChange, type ConfigWriteResult } from "@/lib/agent/config-write";
import { SWARM_CONFIG_KEYS, swarmModeLocked } from "@/lib/swarm/config-keys";
import { readConfigPath } from "@/components/command/settings/use-node-config";
import { nodeArmed } from "@/components/command/settings/use-node-armed";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { DEMO_VIDEO_CONFIG } from "./client-extras";
import { MockAgentClientSigning } from "./client-signing";
import { getMockConfig, mockConfigDeviceId, setMockConfigValue } from "./config";
import { delay } from "./utils";

const REDACTED = "***";

/** Config keys an armed vehicle refuses: the ones that take a link down. */
const GUARDED_KEYS = new Set([
  "agent.profile",
  "ground_station.role",
  "video.wfb.channel",
  "video.wfb.tx_power_dbm",
  "video.wfb.mcs_index",
  "lora.region",
  "mavlink.source",
  "mavlink.serial_port",
  "mavlink.baud_rate",
  "mavlink.system_id",
  "mavlink.component_id",
]);
const GUARDED_SECTIONS = ["network.regulatory.", "network.hotspot.", "radio.crsf."];

const guarded = ({ key, value }: ConfigChange): boolean =>
  GUARDED_KEYS.has(key) ||
  GUARDED_SECTIONS.some((section) => key.startsWith(section)) ||
  (key === "swarm.enabled" && value === "true");

/** Services whose restart cuts a link. */
const LINK_UNITS = /^ados-(mavlink|video|wfb|wfb-rx|radiod|swarmbus|uplink-router|hostapd)$/;

function refuseWhileArmed(opts?: ArmedOverrideOptions): void {
  const deviceId = mockConfigDeviceId();
  if (opts?.force || deviceId === null) return;
  // A demo aircraft always reports its arm state, so unknown does not occur.
  if (nodeArmed(nodeIdForDevice(deviceId), deviceId) !== "armed") return;
  throw new AgentArmedRefusal(JSON.stringify({ error: "E_ARMED", message: "Vehicle is armed", override: "force" }));
}

/** Why the agent refuses `value`, as its answer body, or null. */
function refusal(leaf: ConfigLeaf | undefined, { key, value }: ConfigChange, one: boolean): ConfigWriteResult | null {
  if (!leaf) {
    const message = `Key not found: ${key}`;
    return one ? { error: message } : ({ error: "E_INVALID", field: key, message } as ConfigWriteResult);
  }
  const invalid = (message: string): ConfigWriteResult => ({
    detail: { error: { code: "E_VALIDATION", key, messages: [message] } },
  });
  if (leaf.kind.type === "number" && numberProblem(value, leaf.kind) !== null) {
    return invalid(`${value} is outside ${leaf.kind.min ?? "any"} to ${leaf.kind.max ?? "any"}`);
  }
  if (leaf.kind.type === "choice" && !leaf.kind.values.includes(value)) return invalid(`${value} is not a choice`);
  return null;
}

export class MockAgentClientConfig extends MockAgentClientSigning {
  private leaves: Promise<ConfigSchema> | null = null;

  async getConfigSchema(): Promise<unknown> {
    await delay(60);
    return (await import("./config-schema.json")).default;
  }

  private schema(): Promise<ConfigSchema> {
    return (this.leaves ??= this.getConfigSchema().then(flattenConfigSchema));
  }

  async getConfig(): Promise<Record<string, unknown>> {
    const leaves = await this.schema();
    const stored = getMockConfig();
    const answer: Record<string, unknown> = {};
    for (const leaf of leaves.values()) {
      const path = leaf.key.split(".");
      const last = path.pop() ?? leaf.key;
      let section = answer;
      for (const part of path) section = (section[part] ??= {}) as Record<string, unknown>;
      // The schema gives no default for a list; an agent answers an empty one.
      const value = readConfigPath(stored, leaf.key) ?? leaf.default ?? (leaf.kind.type === "opaque" ? [] : null);
      section[last] = leaf.secret && value ? REDACTED : value;
    }
    // The board and the identity come from beside the config file.
    answer.agent = { ...(answer.agent as Record<string, unknown>), ...(stored.agent as Record<string, unknown>) };
    return answer;
  }

  async setConfigValue(key: string, value: string, opts?: ArmedOverrideOptions): Promise<ConfigWriteResult> {
    const res = await this.store([{ key, value }], opts);
    return res.status === "ok" ? { ...res, key, value: readConfigPath(getMockConfig(), key) } : res;
  }

  async setConfigValues(changes: readonly ConfigChange[], opts?: ArmedOverrideOptions): Promise<ConfigWriteResult> {
    return this.store(changes, opts);
  }

  private async store(changes: readonly ConfigChange[], opts?: ArmedOverrideOptions): Promise<ConfigWriteResult> {
    await delay(80);
    if (changes.some(guarded)) refuseWhileArmed(opts);
    const leaves = await this.schema();
    for (const change of changes) {
      const refused = refusal(leaves.get(change.key), change, changes.length === 1);
      if (refused) return refused;
    }
    const written = (key: string) => changes.find((c) => c.key === key)?.value;
    const mode = written(SWARM_CONFIG_KEYS.mode);
    const unlock = written(SWARM_CONFIG_KEYS.experimentalMotion);
    const unlocked = unlock === undefined ? readConfigPath(getMockConfig(), SWARM_CONFIG_KEYS.experimentalMotion) : unlock === "true";
    if (mode !== undefined && swarmModeLocked(mode, unlocked)) {
      const message = "formation and flocking are locked: swarm.experimental_motion is off";
      return { error: SWARM_MOTION_LOCKED, field: SWARM_CONFIG_KEYS.mode, message } as ConfigWriteResult;
    }
    for (const { key, value } of changes) {
      const type = leaves.get(key)?.kind.type;
      setMockConfigValue(key, type === "number" ? Number(value) : type === "bool" ? value === "true" : value);
    }
    const addressed = changes.some((c) => c.key === "video.wfb.fleet_id" || c.key === "video.wfb.fleet_slot");
    return { status: "ok", persisted: true, applied: true, ...(addressed ? { radio_restart: "pending" } : {}) };
  }

  async setVideoConfig(body: Record<string, unknown>, opts?: ArmedOverrideOptions): Promise<unknown> {
    await delay(80);
    if (Object.keys(body).some((k) => k !== "bitrate_kbps")) refuseWhileArmed(opts);
    if (typeof body.preset === "string") setMockConfigValue("video.wfb.wfb_link_preset", body.preset);
    return { ...DEMO_VIDEO_CONFIG, warnings: [] };
  }

  async restartService(name: string, opts?: ArmedOverrideOptions): Promise<ServiceRestart> {
    await delay(300);
    const unit = name.startsWith("ados-") ? name : `ados-${name}`;
    if (LINK_UNITS.test(unit)) refuseWhileArmed(opts);
    return { status: "ok", message: `Restarted ${unit}`, unit };
  }

  async restartSupervisor(opts?: ArmedOverrideOptions): Promise<SupervisorRestart> {
    await delay(100);
    refuseWhileArmed(opts);
    return { ok: true, message: "agent restart scheduled" };
  }

  async rebootNode(opts?: ArmedOverrideOptions): Promise<void> {
    await delay(300);
    refuseWhileArmed(opts);
  }

  async pinMac(iface: string, mac: string, opts?: ArmedOverrideOptions): Promise<MacPinned> {
    await delay(100);
    refuseWhileArmed(opts);
    return { status: "ok", iface, adapterKey: iface, mac, persisted: true, appliedLive: false, note: "Applies at the next boot" };
  }

  async unpinMac(iface: string, opts?: ArmedOverrideOptions): Promise<MacUnpinned> {
    await delay(100);
    refuseWhileArmed(opts);
    return { status: "ok", iface, adapterKey: iface, removedOverride: true, removedLinkFile: true, note: "" };
  }
}
