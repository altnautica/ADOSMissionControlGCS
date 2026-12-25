/**
 * @module command/nodes-view/dispatch-skill-for-nodes.test
 * @description A batch command takes one operator confirmation for the whole
 * fleet, and only that: every node still goes through the dispatcher's own
 * gates. A node whose skill is disabled, or whose arm state does not meet the
 * skill's requirement, is refused while the rest of the batch runs, and the
 * batch answers once, naming each node that did not take it and why. The
 * per-node context builder is stubbed so each node's arm state and
 * skill state are set directly.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import type { SkillContext, SkillTargetNode } from "@/lib/skills";
import { describeFleetOutcome } from "@/lib/fleet-commands";
import type * as NodeContext from "@/lib/skills/node-context";

const notify = vi.fn();
const confirmDialog = vi.fn(async () => false);

vi.mock("@/lib/skills/node-context", async (importOriginal) => {
  const actual = await importOriginal<typeof NodeContext>();
  return {
    ...actual,
    buildSkillContextForNode: (node: SkillTargetNode): Partial<SkillContext> => ({
      droneId: node._id,
      protocol: null,
      armState: node.deviceId.startsWith("armed") ? "armed" : "disarmed",
      confirm: confirmDialog,
      notify,
    }),
  };
});

import { useSkillRegistry, type Skill } from "@/lib/skills";
import { dispatchSkillForNodes, type BulkTargetNode } from "../bulk-dispatch";

const SKILL_ID = "batch-test-rth";
const performed: string[] = [];

const SKILL: Skill = {
  id: SKILL_ID,
  label: "rth.label",
  icon: "home",
  category: "flight",
  source: "builtin",
  toggle: false,
  confirm: {
    title: "rth.confirm.title",
    message: "rth.confirm.message",
    confirmLabel: "rth.confirm.label",
    variant: "danger",
    gesture: "hold",
  },
  armRequirement: "armed",
  getState: (ctx) =>
    ctx.droneId.includes("locked")
      ? { kind: "disabled", reason: "skills.reason.test-locked" }
      : { kind: "idle" },
  activate: async (ctx) => {
    if (ctx.droneId.includes("rejects")) return { success: false, resultCode: 4, message: "Mode change denied" };
    performed.push(ctx.droneId);
  },
};

function node(deviceId: string, name: string): BulkTargetNode {
  return { _id: `node:${deviceId}`, deviceId, name };
}

afterEach(() => {
  useSkillRegistry.getState().unregister(SKILL_ID);
  performed.length = 0;
  notify.mockClear();
  confirmDialog.mockClear();
});

describe("dispatchSkillForNodes", () => {
  it("runs the batch on eligible nodes and names every other node with its own reason", async () => {
    useSkillRegistry.getState().register(SKILL);

    const outcome = await dispatchSkillForNodes(
      SKILL_ID,
      [node("armed-a", "Alpha"), node("armed-locked", "Bravo"), node("idle-b", "Charlie"), node("armed-rejects", "Delta"), node("armed-c", "Echo")],
      {},
      (message) => `<${message}>`,
    );

    expect(performed.sort()).toEqual(["node:armed-a", "node:armed-c"]);
    expect(outcome).toEqual({
      acknowledged: ["Alpha", "Echo"],
      failures: ["Bravo: <skills.reason.test-locked>", "Charlie: <refusal.needs_armed>", "Delta: <Mode change denied>"],
      attempted: 5,
    });
    const summary = describeFleetOutcome(outcome, "Return home");
    expect(summary.variant).toBe("error");
    for (const name of ["Bravo", "Charlie", "Delta"]) expect(summary.message).toContain(name);
    // One summary replaces the per-node notices, and the batch confirmation
    // the per-node dialog.
    expect(notify).not.toHaveBeenCalled();
    expect(confirmDialog).not.toHaveBeenCalled();
  });

  it("reports a node whose press the dispatcher dropped, instead of counting it as sent", async () => {
    useSkillRegistry.getState().register(SKILL);
    const run = () => dispatchSkillForNodes(SKILL_ID, [node("armed-twice", "Foxtrot")], {}, (message) => message);
    expect((await run()).acknowledged).toEqual(["Foxtrot"]);
    // The debounce swallows the repeat.
    expect((await run()).failures).toEqual(["Foxtrot: nodesView.reason.notSent"]);
  });
});
