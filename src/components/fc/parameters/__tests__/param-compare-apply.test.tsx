/**
 * @module fc/parameters/param-compare-apply.test
 * @description Applying a .param file is a batch of parameter writes and owes
 * the operator the same contract as the grid's Save: an armed vehicle gets one
 * confirmation before anything is sent, every landed write is recorded as
 * pending, the flash commit's real outcome is reported, and a partial batch
 * still refreshes the grid for the writes that landed.
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import type { CommandResult } from "@/lib/protocol/types";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { useDroneStore } from "@/stores/drone-store";
import { useArmedConfirmStore } from "@/stores/armed-confirm-store";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { setTargetArmState } from "../../../../../tests/helpers/target-arm-state";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

let refuse = new Set<string>();
let flashResult: CommandResult | null = null;
const written: Array<[string, number]> = [];

const protocol = {
  isConnected: true,
  setParameter: async (name: string, value: number): Promise<CommandResult> => {
    if (refuse.has(name)) return { success: false, resultCode: 4, message: "timeout" };
    written.push([name, value]);
    return { success: true, resultCode: 0, message: "ok" };
  },
  commitParamsToFlash: async (): Promise<CommandResult> => {
    if (!flashResult) throw new Error("no flash");
    return flashResult;
  },
};

const droneState = { selectedDroneId: "d1", drones: new Map([["d1", { protocol }]]), getSelectedProtocol: () => protocol };
vi.mock("@/stores/drone-manager", () => ({
  useDroneManager: Object.assign(
    (selector?: (s: unknown) => unknown) => (selector ? selector(droneState) : droneState),
    { getState: () => droneState },
  ),
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 28, size: 28, key: index })),
  }),
}));

import { ParamCompare } from "../ParamCompare";

const FC = new Map<string, number>([
  ["ATC_RAT_PIT_P", 1],
  ["WPNAV_SPEED", 500],
]);
const META = new Map<string, ParamMetadata>([
  ["WPNAV_SPEED", { rebootRequired: true } as ParamMetadata],
]);

async function loadFileAndApply(onApplied = vi.fn()) {
  const { container } = render(
    <ParamCompare fcParams={FC} metadata={META} onApplied={onApplied} />,
    { wrapper: IntlWrapper },
  );
  const input = container.querySelector("input[type=file]") as HTMLInputElement;
  const file = new File(["ATC_RAT_PIT_P,11\nWPNAV_SPEED,510\n"], "other.param");
  fireEvent.change(input, { target: { files: [file] } });
  const apply = await screen.findByRole("button", { name: /Apply 2 parameters/ });
  fireEvent.click(apply);
  return onApplied;
}

beforeEach(() => {
  useDroneStore.setState({ armState: "disarmed", connectionState: "connected" });
  setTargetArmState("d1", "disarmed", protocol);
  useArmedConfirmStore.setState({ open: false, context: null, _resolve: null });
  useParamSafetyStore.getState().clear();
  toast.mockClear();
  written.length = 0;
  refuse = new Set();
  flashResult = { success: true, resultCode: 0, acknowledged: true, message: "ok" };
});

describe("ParamCompare apply", () => {
  it("refuses a batch import while the vehicle may be armed", async () => {
    setTargetArmState("d1", "armed", protocol);
    useDroneStore.setState({ armState: "armed", connectionState: "connected" });
    const { container } = render(
      <ParamCompare fcParams={FC} metadata={META} onApplied={vi.fn()} />,
      { wrapper: IntlWrapper },
    );
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["ATC_RAT_PIT_P,11\n"], "other.param")] } });
    const apply = await screen.findByRole("button", { name: /Apply 1 parameter/ });
    expect((apply as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(apply);
    expect(written).toEqual([]);
    expect(useArmedConfirmStore.getState().open).toBe(false);
  });

  it("records each write as pending until the flash commit lands", async () => {
    flashResult = { success: false, resultCode: -1, message: "Not connected" };
    await loadFileAndApply();

    await waitFor(() => expect(written).toHaveLength(2));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        "2 of 2 parameters written but not stored: the values are lost when the vehicle loses power.",
        "error",
      ),
    );
    // A failed commit leaves both writes pending: they are RAM-only.
    expect([...paramRecordsOf(useParamSafetyStore.getState(), "d1").pendingWrites.keys()].sort()).toEqual([
      "ATC_RAT_PIT_P",
      "WPNAV_SPEED",
    ]);
  });

  it("refreshes the grid on a partial batch and reports the reboot need of what landed", async () => {
    refuse = new Set(["ATC_RAT_PIT_P"]);
    const onApplied = await loadFileAndApply();

    await waitFor(() =>
      expect(onApplied).toHaveBeenCalledWith({ protocol, written: new Map([["WPNAV_SPEED", 510]]), allLanded: false, rebootRequired: true }),
    );
    expect(written).toEqual([["WPNAV_SPEED", 510]]);
    expect(toast).toHaveBeenCalledWith(
      "1 of 2 parameters written and stored. Failed: ATC_RAT_PIT_P: timeout",
      "info",
    );
    // The failure stays selected for a retry; the landed one is no longer offered.
    expect(await screen.findByRole("button", { name: /Apply 1 parameter$/ })).toBeTruthy();
  });

  /** Load `text` with WPNAV_SPEED documented for 20 to 2000. */
  async function loadFile(text: string, props: Partial<Parameters<typeof ParamCompare>[0]> = {}) {
    const meta = new Map<string, ParamMetadata>([["WPNAV_SPEED", { range: { min: 20, max: 2000 } } as ParamMetadata]]);
    const { container } = render(<ParamCompare fcParams={FC} metadata={meta} onApplied={vi.fn()} {...props} />, { wrapper: IntlWrapper });
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([text], "other.param")] } });
    return screen.findByRole("button", { name: /^Apply \d+ parameters?$/ });
  }

  it("asks about a file value outside the documented range, and writes it when told to", async () => {
    fireEvent.click(await loadFile("ATC_RAT_PIT_P,11\nWPNAV_SPEED,5000\n"));
    const { question, answer } = useSaveQuestionStore.getState();
    expect(question).toEqual({ kind: "range", values: [{ name: "WPNAV_SPEED", label: "WPNAV_SPEED", value: "5000", min: "20", max: "2000" }] });
    expect(written).toEqual([]);
    answer(true);
    await waitFor(() => expect(written).toEqual([["ATC_RAT_PIT_P", 11], ["WPNAV_SPEED", 5000]]));
  });

  it("writes nothing after Go back", async () => {
    fireEvent.click(await loadFile("ATC_RAT_PIT_P,11\nWPNAV_SPEED,5000\n"));
    useSaveQuestionStore.getState().answer(false);
    await Promise.resolve();
    expect(written).toEqual([]);
  });

  it("ticks and clears one row by its box, once per click", async () => {
    const apply = await loadFile("ATC_RAT_PIT_P,11\nWPNAV_SPEED,510\n");
    const box = screen.getByRole("checkbox", { name: "WPNAV_SPEED" });
    fireEvent.click(box);
    expect(box).not.toBeChecked();
    expect(apply).toHaveTextContent("Apply 1 parameter");
    fireEvent.click(box);
    expect(box).toBeChecked();
  });

  it("does not offer a parameter the vehicle lacks, by Select all either", async () => {
    const apply = await loadFile("ATC_RAT_PIT_P,11\nFENCE_ALT_MAX,120\n");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.queryByRole("checkbox", { name: "FENCE_ALT_MAX" })).toBeNull();
    fireEvent.click(apply);
    await waitFor(() => expect(written).toEqual([["ATC_RAT_PIT_P", 11]]));
  });

  it("stops at Stop: what is on the way lands, the rest is named as not sent", async () => {
    const many = new Map(Array.from({ length: 40 }, (_, i) => [`SERVO${i}_MIN`, 1000]));
    const answers: (() => void)[] = [];
    const set = vi.spyOn(protocol, "setParameter").mockImplementation((_name, value) => new Promise((resolve) => {
      answers.push(() => resolve({ success: true, resultCode: 0, message: "ok", value }));
    }));
    fireEvent.click(await loadFile([...many.keys()].map((name) => `${name},1100`).join("\n"), { fcParams: many }));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0]();
    await waitFor(() => expect(answers).toHaveLength(5));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    for (const answer of answers) answer();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^5 of 40 parameters written.*: not sent/), "info"));
    expect(set).toHaveBeenCalledTimes(5);
    set.mockRestore();
  });
});
