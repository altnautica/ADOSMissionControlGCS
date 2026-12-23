/**
 * Bindings: a key taken from another skill is said on screen and can be given
 * back, a reserved key never fires a skill, and a controller hold can be timed
 * without making a safety action quicker than it shipped.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, renderHook, screen } from "@testing-library/react";

const { toast, activate } = vi.hoisted(() => ({ toast: vi.fn(), activate: vi.fn(async () => {}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/skills", async (original) => ({
  ...(await original<typeof import("@/lib/skills")>()),
  activateBound: activate,
}));

import { IntlWrapper, renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import messages from "../../../../locales/en.json";
import { useSkillInput } from "@/hooks/use-skill-input";
import { SPEC_BINDINGS, type Ds4Binding } from "@/lib/input/ds4-bindings";
import { exportControls, importControls, useControlsStore } from "@/stores/controls-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";
import { DEFAULT_LOADOUT_ID, cloneDefaultLoadout } from "@/stores/settings/keybindings-slice";
import { useSkillInputStore } from "@/stores/skill-input-store";
import { ControlsSettings } from "../ControlsSettings";
import { HoldTimeField } from "../HoldTimeField";
import { SkillBindingsSection } from "../SkillBindingsSection";

const text = messages.configUi.controlsSettings;
const keyOf = (skillId: string) =>
  useSettingsStore.getState().loadouts[DEFAULT_LOADOUT_ID].slots.find((s) => s.skillId === skillId)?.key;

beforeEach(() => {
  toast.mockClear();
  activate.mockClear();
  useSettingsStore.setState({ loadouts: { [DEFAULT_LOADOUT_ID]: cloneDefaultLoadout() }, activeLoadoutId: DEFAULT_LOADOUT_ID });
  useControlsStore.setState({ bindings: null });
});
afterEach(cleanup);

describe("rebinding a key", () => {
  it("says which skill lost it, and Undo gives both their keys back", () => {
    renderWithIntl(<SkillBindingsSection />);
    fireEvent.click(screen.getByRole("button", { name: /^Change the key of takeoff/i }));
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "L", code: "KeyL", shiftKey: true })));
    expect(keyOf("takeoff")).toBe("shift+l");
    expect(keyOf("land")).toBeNull();
    const [message, , options] = toast.mock.lastCall!;
    expect(message).toMatch(/land has no key/i);
    act(() => options.action.onClick());
    expect(keyOf("takeoff")).toBe("shift+t");
    expect(keyOf("land")).toBe("shift+l");
  });

  it("offers no controller button there: every one belongs to the cockpit", () => {
    renderWithIntl(<SkillBindingsSection />);
    expect(screen.queryByRole("button", { name: /gamepad button/i })).toBeNull();
    expect(screen.getByText(messages.skillBindings.staysHere)).toBeInTheDocument();
  });
});

it("a key that became reserved after it was bound fires no skill", () => {
  useDroneManager.setState({ selectedDroneId: "drone-1" });
  const loadout = cloneDefaultLoadout();
  loadout.slots[2].key = "p";
  useSettingsStore.setState({ loadouts: { [DEFAULT_LOADOUT_ID]: loadout } });
  const release = useSkillInputStore.getState().acquireSurface();
  renderHook(() => useSkillInput(), { wrapper: IntlWrapper });
  fireEvent.keyDown(window, { key: "p", code: "KeyP" });
  expect(activate).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: "T", code: "KeyT", shiftKey: true });
  expect(activate).toHaveBeenCalledOnce();
  release();
  useDroneManager.setState({ selectedDroneId: null });
});

describe("hold time", () => {
  const hold = (action: string, hold_ms: number): Ds4Binding => ({
    control: "square", with: [], gesture: "hold", hold_ms, when: null, action, rumble: null, locked: false,
  });
  const type = (value: string) => fireEvent.change(screen.getByLabelText(text.holdFor), { target: { value } });

  it("takes 0.3 to 3 s for an ordinary action", () => {
    const onChange = vi.fn();
    renderWithIntl(<HoldTimeField binding={hold("land", 1500)} onChange={onChange} />);
    type("0.2");
    type("3.1");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Enter 0.3 to 3 s.")).toBeInTheDocument();
    type("0.3");
    expect(onChange).toHaveBeenCalledExactlyOnceWith(300);
  });

  it("only lengthens a safety action", () => {
    const onChange = vi.fn();
    renderWithIntl(<HoldTimeField binding={hold("rth", 2000)} onChange={onChange} />);
    type("1.9");
    expect(onChange).not.toHaveBeenCalled();
    type("2.5");
    expect(onChange).toHaveBeenCalledExactlyOnceWith(2500);
  });

  it("is saved with the control's binding", () => {
    renderWithIntl(<ControlsSettings />);
    fireEvent.click(document.querySelector('[data-hotspot="triangle"] > *')!);
    fireEvent.change(screen.getAllByLabelText(text.holdFor)[0], { target: { value: "0.8" } });
    fireEvent.click(screen.getByTestId("controls-save"));
    expect(useControlsStore.getState().bindings?.find((b) => b.action === "takeoff")?.hold_ms).toBe(800);
  });
});

describe("importing a controls file", () => {
  const file = (change: (rows: Ds4Binding[]) => void) => {
    const rows = structuredClone(SPEC_BINDINGS) as Ds4Binding[];
    change(rows);
    return JSON.stringify({ ...exportControls(), profile: "user", bindings: rows });
  };

  it("refuses a safety action on a control that does not exist", () => {
    const err = importControls(file((rows) => { rows.find((b) => b.action === "rth" && b.locked)!.control = "nope"; }));
    expect(err?.key).toBe("unknownBinding");
    expect(useControlsStore.getState().bindings).toBeNull();
  });

  it("refuses a safety hold shorter than it shipped", () => {
    const err = importControls(file((rows) => { rows.find((b) => b.action === "arm")!.hold_ms = 200; }));
    expect(err?.key).toBe("holdTooShort");
  });
});
