/**
 * A flight command that keeps running (follow this device) says so on the
 * node home: its button is pressed and offers to stop it. One that cannot run
 * is disabled, and one that is a single act has no pressed state.
 *
 * @license GPL-3.0-only
 */

import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { useSkillRegistry, type Skill, type SkillState } from "@/lib/skills";
import { FlightActions } from "../FlightActions";

const DRONE = "node:d1";
let following: SkillState = { kind: "idle" };

const skill = (id: string, label: string, over: Partial<Skill>): Skill =>
  ({ id, label, icon: "Crosshair", category: "flight", activate: async () => undefined, getState: () => ({ kind: "idle" }), ...over }) as Skill;

const SKILLS = [
  skill("test.follow", "skills.followDevice", { toggle: true, deactivate: async () => undefined, getState: () => following }),
  skill("test.land", "skills.land", {}),
];

function setStates(state: SkillState) {
  following = state;
  useSkillRegistry.setState({ states: new Map([[DRONE, new Map([["test.follow", state]])]]) });
}

afterEach(() => {
  for (const s of SKILLS) useSkillRegistry.getState().unregister(s.id);
});

describe("FlightActions", () => {
  it("shows a running toggle as pressed, and names the press that ends it", () => {
    for (const s of SKILLS) useSkillRegistry.getState().register(s);
    renderWithIntl(<FlightActions droneId={DRONE} />);
    expect(screen.getByRole("button", { name: "Follow this device" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Land" }).hasAttribute("aria-pressed")).toBe(false);

    act(() => setStates({ kind: "active" }));
    expect(screen.getByRole("button", { name: "Stop: Follow this device" }).getAttribute("aria-pressed")).toBe("true");
  });
});
