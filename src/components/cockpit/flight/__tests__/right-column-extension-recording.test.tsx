/**
 * @license GPL-3.0-only
 *
 * With a camera extension's record skill, the shutter shows that skill's own
 * state: it reads "Stop recording" while the extension records.
 */

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";

const fire = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/hooks/use-ds4-dispatcher", () => ({ firePluginSkill: fire }));
vi.mock("@/lib/agent/resolve-agent", () => ({ resolveLocalAgentForDrone: () => null }));

import { useSkillRegistry } from "@/lib/skills";
import { RightColumn } from "../RightColumn";

const DRONE = "node:ext-rec";
const SKILL = "com.example.camera:record";
let saved: Pick<ReturnType<typeof useSkillRegistry.getState>, "skills" | "states">;

function recording(on: boolean) {
  act(() =>
    useSkillRegistry.setState({ states: new Map([[DRONE, new Map([[SKILL, { kind: on ? "active" : "idle" }]])]]) } as never),
  );
}

beforeEach(() => {
  const { skills, states } = useSkillRegistry.getState();
  saved = { skills, states };
  useSkillRegistry.setState({ skills: new Map([[SKILL, { id: SKILL, source: "plugin", toggle: true }]]) } as never);
  recording(false);
});
afterEach(() => {
  cleanup();
  useSkillRegistry.setState(saved);
});

describe("extension recording on the shutter", () => {
  it("follows the record skill's state and fires the skill", () => {
    renderWithIntl(<RightColumn droneId={DRONE} />);
    fireEvent.click(screen.getByRole("button", { name: "Video" }));
    const shutter = screen.getByTestId("fs-shutter");
    expect(shutter.getAttribute("aria-label")).toBe("Start recording");
    fireEvent.click(shutter);
    expect(fire).toHaveBeenCalledTimes(1);
    recording(true);
    expect(shutter.getAttribute("aria-label")).toBe("Stop recording");
    expect(shutter.dataset.recording).toBe("true");
    recording(false);
    expect(shutter.dataset.recording).toBe("false");
  });
});
