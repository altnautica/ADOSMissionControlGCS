/**
 * A command that throws on its way out is told to the operator, and taking
 * control ends a running position follow like every other hand-over.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as followMe from "@/lib/follow-me";
import { activate, deactivate, useSkillRegistry, type Skill, type SkillContext } from "@/lib/skills";
import { getCooldownState } from "@/lib/skills/cooldown";
import { useFollowMeStore } from "@/stores/follow-me-store";

const DRONE = "drone-dispatch-failure";
const notify = vi.fn();
const ctx = { droneId: DRONE, protocol: null, armState: "armed", notify, confirm: vi.fn() } as unknown as SkillContext;

function register(over: Partial<Skill> & Pick<Skill, "id">): void {
  useSkillRegistry.getState().register({
    label: over.id, icon: "Plane", category: "flight", source: "builtin", toggle: false,
    getState: () => ({ kind: "idle" }), activate: async () => undefined, ...over,
  } as Skill);
}

beforeEach(() => notify.mockClear());
afterEach(() => {
  vi.restoreAllMocks();
  useFollowMeStore.getState().deactivate();
  for (const id of ["test-throws", "test-stop-throws", "test-replaced", "take_control"]) useSkillRegistry.getState().unregister(id);
});

describe("skill dispatch", () => {
  it("shows why a start or a stop did not get through", async () => {
    register({ id: "test-throws", activate: async () => { throw new Error("send failed"); } });
    await activate("test-throws", ctx);
    expect(notify).toHaveBeenLastCalledWith("send failed", "error");

    register({ id: "test-stop-throws", toggle: true, deactivate: async () => { throw new Error("no path"); } });
    await deactivate("test-stop-throws", ctx);
    expect(notify).toHaveBeenLastCalledWith("no path", "error");
  });

  it("says nothing of a command a newer one replaced, and does not count it as done", async () => {
    const replaced = { success: false, resultCode: -1, message: "superseded" };
    register({ id: "test-replaced", cooldownMs: 60_000, activate: async () => replaced });
    await activate("test-replaced", ctx);
    expect(notify).not.toHaveBeenCalled();
    expect(getCooldownState(DRONE, "test-replaced")).toBeNull();
  });

  it("ends the position follow when the operator takes control", async () => {
    const stop = vi.spyOn(followMe, "stopFollowMe").mockImplementation(() => {});
    register({ id: "take_control" });
    useFollowMeStore.getState().activate(DRONE, "One");
    await activate("take_control", ctx);
    expect(stop).toHaveBeenCalledOnce();
  });
});
