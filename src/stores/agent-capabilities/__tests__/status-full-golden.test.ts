/**
 * The two `/api/status/full` bodies the agent's own tests write, read the way
 * Mission Control reads them: no radio reading is lost on the way in, and a
 * decoding ground station gives the drone it relays a video URL.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";

import { linkStateReach } from "@/lib/nodes/radio-reach";
import { StatusFullSchema } from "@/lib/agent/agent-api.generated";
import { mapFullStatusToNodeStatus } from "@/lib/agent/full-status-to-node-status";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { planRelayedEnrollment } from "@/lib/agent/relayed-peers";
import type { LanStatusFull } from "@/lib/agent/types";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import drone from "@/mock/agent/status-full-drone.generated.json";
import groundStation from "@/mock/agent/status-full-ground-station.generated.json";
import { normalizeRadio } from "../normalize-radio";

/** Wire keys this app does not read: transmitter counters shown nowhere. */
const UNREAD = new Set(["restartCount", "txBytesPerS", "txZombieKills"]);

describe.each([
  ["drone", drone],
  ["ground station", groundStation],
])("the %s body", (_name, body) => {
  it("matches the published contract", () => {
    expect(StatusFullSchema.safeParse(body).error).toBeUndefined();
  });

  it("keeps every radio reading the agent sent", () => {
    const radio = normalizeRadio(body.radio) as unknown as Record<string, unknown>;
    const { regPosture, ...rest } = body.radio;
    for (const [key, value] of Object.entries(rest)) {
      if (value === null || UNREAD.has(key)) continue;
      // What the agent leaves out may be filled in as null; what it sent stays.
      expect({ [key]: radio[key] }).toMatchObject({ [key]: value });
    }
    expect(radio.regPosture).toBe(regPosture.mode);
  });
});

describe("a decoding ground station", () => {
  it("gives the drone it relays a video URL", () => {
    const deviceId = "ground-0001";
    useLocalNodesStore.setState({
      nodes: [{ deviceId, name: "Ground", hostname: "http://192.0.2.10:8080", apiKey: "k" } as LocalNode],
    });
    const status = mapFullStatusToNodeStatus(groundStation as unknown as LanStatusFull, {
      deviceId,
      name: "Ground",
      hostname: "http://192.0.2.10:8080",
    } as Parameters<typeof mapFullStatusToNodeStatus>[1]);
    const radio = normalizeRadio(status.radio);

    const [enrolled] = planRelayedEnrollment({
      groundNodes: [
        {
          deviceId,
          nodeId: nodeIdForDevice(deviceId),
          status,
          radioUp: linkStateReach(radio!.state) === "up",
        },
      ],
      directlyPairedDeviceIds: new Set([deviceId]),
    });

    expect(enrolled.deviceId).toBe("drone-0001");
    expect(enrolled.funneledStatus?.videoWhepUrl).toMatch(/^http:\/\/192\.0\.2\.10.*\/whep/);
  });
});
