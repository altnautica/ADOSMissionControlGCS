/**
 * @license GPL-3.0-only
 *
 * The one reader of agent error bodies, over each shape the agent's routes
 * really answer with.
 */

import { describe, expect, it } from "vitest";
import { agentRefusal, refusalSentence, type AgentRefusal } from "@/lib/agent/agent-client/transport";

const cases: Array<[string, unknown, AgentRefusal | null]> = [
  [
    "the armed guard",
    { error: "E_ARMED", message: "Vehicle is armed", override: "force" },
    { code: "E_ARMED", message: "Vehicle is armed", needsForce: false },
  ],
  [
    "a coded error under detail, with the radio question beside it",
    {
      detail: { error: { code: "E_WLAN0_BUSY_AP_ACTIVE", message: "The access point is using the radio" } },
      needs_force: true,
    },
    { code: "E_WLAN0_BUSY_AP_ACTIVE", message: "The access point is using the radio", needsForce: true },
  ],
  [
    "a config validation with its key and reasons",
    {
      detail: {
        error: { code: "E_VALIDATION", key: "mavlink.system_id", messages: ["must be at least 1", "got 0"] },
      },
    },
    {
      code: "E_VALIDATION",
      message: "must be at least 1; got 0",
      field: "mavlink.system_id",
      needsForce: false,
    },
  ],
  [
    "a refused field",
    { error: "E_INVALID", field: "ssid", message: "too long" },
    { code: "E_INVALID", message: "too long", field: "ssid", needsForce: false },
  ],
  [
    "a config write that names an unknown key",
    { error: "Key not found: a.b" },
    { code: null, message: "Key not found: a.b", needsForce: false },
  ],
  [
    "a plain detail sentence",
    { detail: "Not found" },
    { code: null, message: "Not found", needsForce: false },
  ],
  ["a detail list with nothing to read", { detail: [{ loc: ["body"] }] }, null],
  ["a body that is not JSON", "<html>502</html>", null],
  ["a success", { status: "ok" }, null],
];

describe("agentRefusal", () => {
  it.each(cases)("reads %s", (_name, body, expected) => {
    expect(agentRefusal(body)).toEqual(expected);
    if (typeof body !== "string") expect(agentRefusal(JSON.stringify(body))).toEqual(expected);
  });

  it("names the field in the sentence the operator reads", () => {
    const refusal = agentRefusal({ error: "E_INVALID", field: "ssid", message: "too long" });
    expect(refusal && refusalSentence(refusal)).toBe("ssid: too long");
  });
});
