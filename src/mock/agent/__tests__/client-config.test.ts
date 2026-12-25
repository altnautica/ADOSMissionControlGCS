/**
 * @license GPL-3.0-only
 *
 * The demo's config surface answers as an agent does: a set of changes is
 * stored whole or not at all, and an unknown or out-of-range key is refused.
 */

import { describe, expect, it } from "vitest";
import { MockAgentClient } from "@/mock/mock-agent";
import { configWriteFailure } from "@/lib/agent/config-write";
import { refusalText } from "@/lib/hud/refusal";
import { readConfigPath } from "@/components/command/settings/use-node-config";

const client = new MockAgentClient();
const read = async (key: string) => readConfigPath(await client.getConfig(), key);

describe("demo config surface", () => {
  it("stores nothing of a set that holds a refused value", async () => {
    const before = await read("swarm.separation.radius_m");
    const res = await client.setConfigValues([
      { key: "swarm.separation.radius_m", value: "9" },
      { key: "video.wfb.fleet_id", value: "99999999" },
    ]);
    expect(configWriteFailure(res)).toBeTruthy();
    expect(await read("swarm.separation.radius_m")).toEqual(before);
  });

  it("stores a set, typed, and says the radio restarts for a fleet address", async () => {
    const res = await client.setConfigValues([
      { key: "video.wfb.fleet_id", value: "7" },
      { key: "video.wfb.auto_hop_enabled", value: "false" },
    ]);
    expect(configWriteFailure(res)).toBeNull();
    expect(res.radio_restart).toBe("pending");
    expect(await read("video.wfb.fleet_id")).toBe(7);
    expect(await read("video.wfb.auto_hop_enabled")).toBe(false);
  });

  it("keeps the moving swarm modes locked until experimental motion is on", async () => {
    const refused = configWriteFailure(await client.setConfigValue("swarm.mode", "formation"));
    expect(refused).toBe(refusalText("swarm_motion_locked"));
    expect(await read("swarm.mode")).toBe("hold");
    const both = [
      { key: "swarm.experimental_motion", value: "true" },
      { key: "swarm.mode", value: "formation" },
    ];
    expect(configWriteFailure(await client.setConfigValues(both))).toBeNull();
    expect(await read("swarm.mode")).toBe("formation");
  });

  it("refuses a key the agent does not have", async () => {
    expect(configWriteFailure(await client.setConfigValue("no.such.key", "1"))).toContain("no.such.key");
  });
});
