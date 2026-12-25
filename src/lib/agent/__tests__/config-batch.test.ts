/**
 * @license GPL-3.0-only
 *
 * A set of config changes goes to the node as one write, an agent that takes
 * one key per request is written key by key, and the schema document is read
 * into the leaves every settings row takes its range and restart mark from.
 */

import { describe, expect, it, vi } from "vitest";
import { AgentArmedRefusal, AgentHttpError } from "@/lib/agent/agent-client/transport";
import type { AgentConfigClient, ConfigAccess } from "@/lib/agent/config-access";
import { writeConfigChanges } from "../config-batch";
import { flattenConfigSchema, numberProblem } from "../config-schema";

const PAIR = [{ key: "a", value: "50" }, { key: "b", value: "60" }];

function access(client: Partial<AgentConfigClient>): ConfigAccess {
  return { mode: "direct", client: client as AgentConfigClient };
}

describe("writeConfigChanges", () => {
  it("sends every change in one request", async () => {
    const setConfigValue = vi.fn();
    const setConfigValues = vi.fn(async () => ({
      status: "ok", persisted: true, applied: true, radio_restart: "pending" as const,
    }));
    const saved = await writeConfigChanges(access({ setConfigValue, setConfigValues }), PAIR);
    expect(setConfigValues).toHaveBeenCalledTimes(1);
    expect(setConfigValue).not.toHaveBeenCalled();
    expect(saved).toEqual({ landed: ["a", "b"], failure: null, radioRestartPending: true, notApplied: null });
  });

  it("says what the node could not apply of the values it stored", async () => {
    const failures = ["systemctl --no-block stop ados-crsf.service", "crsf-enabled: denied"];
    const answer = { status: "ok", persisted: true, applied: false, side_effect_failures: failures };
    const setConfigValues = vi.fn(async () => answer);
    const both = await writeConfigChanges(access({ setConfigValues }), PAIR);
    expect(both).toMatchObject({ landed: ["a", "b"], failure: null, notApplied: failures.join("; ") });
    const setConfigValue = vi.fn(async () => answer);
    const one = await writeConfigChanges(access({ setConfigValue }), PAIR.slice(0, 1));
    expect(one).toMatchObject({ landed: ["a"], failure: null, notApplied: failures.join("; ") });
  });

  it("lands nothing, and retries nothing, when the node refuses the set for a reason", async () => {
    const setConfigValue = vi.fn();
    const setConfigValues = vi.fn(async () => ({
      detail: { error: { code: "E_VALIDATION", key: "a", messages: ["too high"] } },
    }));
    const saved = await writeConfigChanges(access({ setConfigValue, setConfigValues }), PAIR);
    expect(saved.landed).toEqual([]);
    expect(String(saved.failure)).toContain("too high");
    expect(setConfigValue).not.toHaveBeenCalled();
  });

  it("writes an older agent key by key, and lands a pair it takes in one order only", async () => {
    const node = { a: 1, b: 2 };
    const setConfigValue = vi.fn(async (key: string, value: string) => {
      const next = { ...node, [key]: Number(value) };
      if (next.a >= next.b) return { error: "a must be less than b" };
      Object.assign(node, next);
      return { status: "ok", persisted: true };
    });
    const setConfigValues = vi.fn(async () => {
      throw new AgentHttpError(422, "field required");
    });
    const saved = await writeConfigChanges(access({ setConfigValue, setConfigValues }), PAIR);
    expect(node).toEqual({ a: 50, b: 60 });
    expect(saved.failure).toBeNull();
    expect([...saved.landed].sort()).toEqual(["a", "b"]);
  });

  it("passes the armed refusal on, so the operator is asked", async () => {
    const setConfigValues = vi.fn(async () => {
      throw new AgentArmedRefusal('{"error":"E_ARMED"}');
    });
    await expect(writeConfigChanges(access({ setConfigValues }), PAIR)).rejects.toBeInstanceOf(AgentArmedRefusal);
  });
});

describe("flattenConfigSchema", () => {
  const leaves = flattenConfigSchema({
    $defs: {
      Wfb: {
        type: "object",
        "x-restart": ["ados-wfb"],
        "x-reboot": true,
        properties: {
          power: { anyOf: [{ type: "integer", minimum: 1, maximum: 30 }, { type: "null" }], default: null },
          live: { type: "boolean", "x-reboot": false },
        },
      },
    },
    properties: {
      wfb: { $ref: "#/$defs/Wfb" },
      key: { type: "string", "x-secret": true },
      gain: { type: "number", exclusiveMinimum: 0, maximum: 1, "x-reboot": true },
      mode: { enum: ["a", "b"] },
      gpio: { type: "boolean", "x-upgrade": true },
      list: { type: "array" },
    },
  });

  it("reads bounds through references and nullable unions", () => {
    expect(leaves.get("wfb.power")?.kind).toMatchObject({ type: "number", integer: true, min: 1, max: 30 });
    expect(leaves.get("mode")?.kind).toEqual({ type: "choice", values: ["a", "b"] });
    expect(leaves.get("list")?.kind.type).toBe("opaque");
    expect(leaves.get("key")?.secret).toBe(true);
  });

  it("gives a key the restart of its block unless it says it applies live", () => {
    expect(leaves.get("wfb.power")?.restart).toEqual(["ados-wfb"]);
    expect(leaves.get("wfb.live")?.restart).toBeNull();
    // No single service reads it: the node itself restarts.
    expect(leaves.get("gain")?.restart).toEqual([]);
    expect(leaves.get("mode")?.restart).toBeNull();
  });

  it("knows a key only the installer reads, which no restart applies", () => {
    expect(leaves.get("gpio")).toMatchObject({ upgrade: true, restart: null });
    expect(leaves.get("mode")?.upgrade).toBe(false);
  });

  it("checks a number against those bounds", () => {
    const gain = leaves.get("gain")?.kind;
    const power = leaves.get("wfb.power")?.kind;
    if (gain?.type !== "number" || power?.type !== "number") throw new Error("both are numbers");
    expect(numberProblem("0", gain)).toBe("range");
    expect(numberProblem("0.5", gain)).toBeNull();
    expect(numberProblem("1.5", power)).toBe("notWhole");
    expect(numberProblem("31", power)).toBe("range");
    // Empty unsets an optional number, and is no value for any other.
    expect(numberProblem("", power)).toBeNull();
    expect(numberProblem("", gain)).toBe("notNumber");
  });
});
