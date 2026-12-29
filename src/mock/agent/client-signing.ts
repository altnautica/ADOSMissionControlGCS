/**
 * @module mock/agent/client-signing
 * @description MAVLink signing answers for demo mode, for the focused node's
 * flight controller: ArduPilot signs, the other firmwares give the agent's own
 * reason why they do not and no signed frame is counted. `MockAgentClient`
 * extends this.
 * @license GPL-3.0-only
 */

import type {
  DisableAnswer,
  EnrollAnswer,
  SigningCounters,
} from "@/lib/agent/agent-api.generated";
import { MockAgentClientExtras } from "./client-extras";
import { focusedFcFirmware, focusedFcVersion } from "./focused-vehicle";
import { delay, startTime } from "./utils";

/** Each firmware family's name, and the agent's reason why it cannot sign. */
const FIRMWARES: Readonly<Record<string, { name: string; reason: string }>> = {
  ardupilot: { name: "ArduPilot", reason: "ok" },
  px4: { name: "PX4", reason: "firmware_px4_no_persistent_store" },
  betaflight: { name: "Betaflight", reason: "msp_protocol" },
  inav: { name: "iNav", reason: "msp_protocol" },
};

export class MockAgentClientSigning extends MockAgentClientExtras {
  async getSigningCapability(): Promise<{
    supported: boolean;
    reason: string;
    firmware_name: string | null;
    firmware_version: string | null;
    signing_params_present: boolean;
    agent_commands_unsigned_rejected_risk: boolean | null;
  }> {
    await delay(50);
    const family = focusedFcFirmware();
    const firmware = family === null ? undefined : FIRMWARES[family];
    const supported = family === "ardupilot";
    return {
      supported,
      reason: firmware?.reason ?? "fc_not_connected",
      firmware_name: firmware?.name ?? null,
      firmware_version: focusedFcVersion(),
      signing_params_present: supported,
      agent_commands_unsigned_rejected_risk: supported ? false : null,
    };
  }

  async enrollSigningKey(
    keyHex: string,
    _linkId: number,
    agentHoldsKey = false,
  ): Promise<EnrollAnswer> {
    await delay(400);
    // Derive a fake fingerprint from the first 8 hex chars of SHA-256.
    // Using a synchronous pseudo-hash keeps the demo zero-dep.
    const keyId = keyHex.slice(0, 8);
    return {
      sent: true,
      verified: true,
      key_id: keyId,
      enrolled_at: new Date().toISOString(),
      agent_holds_key: agentHoldsKey,
    };
  }

  async disableSigningOnFc(): Promise<DisableAnswer> {
    await delay(200);
    return { sent: true, verified: true };
  }

  async getSigningCounters(): Promise<SigningCounters> {
    await delay(40);
    if (focusedFcFirmware() !== "ardupilot") {
      return { observed: true, tx_signed_count: 0, rx_signed_count: 0, last_signed_rx_at: null };
    }
    // Steady trickle so the debug view shows non-zero counters.
    const uptimeSec = (Date.now() - startTime) / 1000;
    return {
      observed: true,
      tx_signed_count: Math.floor(uptimeSec * 5),
      rx_signed_count: Math.floor(uptimeSec * 10),
      last_signed_rx_at: Date.now() / 1000,
    };
  }
}
