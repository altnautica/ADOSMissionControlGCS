/**
 * The CAN page's tools: a node opens from the keyboard, an echo is found once
 * the frame log is full, and an ESC sweep does not start out at full throttle.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import messages from "../../../../../locales/en.json";
import { useDroneStore } from "@/stores/drone-store";
import { useDroneCanBusStore, type DecodedFrame } from "@/stores/dronecan/bus-store";
import { useDroneCanNodeStore, type NodeEntry } from "@/stores/dronecan/node-store";
import { NodeBrowserSection } from "../NodeBrowserSection";
import { EscSweepCard } from "../test-utilities/EscSweepCard";
import { ManualFrameInjectCard } from "../test-utilities/ManualFrameInjectCard";

const inject = messages.canConfig.testUtilities.inject;

const frame = (canId: number, payload: number[] = []): DecodedFrame => ({
  t: 0,
  dir: "in",
  canId,
  payload: new Uint8Array(payload),
  decoded: { kind: "message", dataTypeId: 1, srcNodeId: 1 },
});

beforeEach(() => useDroneStore.setState({ connectionState: "connected", armState: "disarmed" }));
afterEach(() => {
  cleanup();
  useDroneCanBusStore.getState().frames.clear();
  useDroneCanNodeStore.setState({ nodes: new Map() });
});

it("a node opens from its name's own button", () => {
  const node = { nodeId: 42, lastSeen: Date.now(), statusHistory: [], nodeInfo: { name: "gps" } } as unknown as NodeEntry;
  useDroneCanNodeStore.setState({ nodes: new Map([[42, node]]) });
  const onSelectNode = vi.fn();
  renderWithIntl(<NodeBrowserSection onSelectNode={onSelectNode} />);
  fireEvent.click(screen.getByRole("button", { name: "Open node 42, gps" }));
  expect(onSelectNode).toHaveBeenCalledExactlyOnceWith(42);
});

it("finds the echo of a sent frame when the frame log is already full", async () => {
  const { frames } = useDroneCanBusStore.getState();
  for (let i = 0; i < frames.capacity; i++) frames.push(frame(i));
  const transport = { send: vi.fn(async () => void frames.push(frame(0x18000000, [0x11]))) };
  renderWithIntl(<ManualFrameInjectCard transport={transport} />);
  fireEvent.change(screen.getByLabelText(inject.canId), { target: { value: "18000000" } });
  fireEvent.change(screen.getByLabelText(inject.dlc), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(inject.data), { target: { value: "11" } });
  fireEvent.click(screen.getByRole("button", { name: inject.button }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: inject.confirmSend }));
  });
  expect(await screen.findByTestId("inject-echo-seen")).toBeInTheDocument();
});

it("an ESC sweep ends at 1200 µs unless the operator types more", () => {
  renderWithIntl(<EscSweepCard client={null} />);
  expect(screen.getByLabelText(messages.canConfig.testUtilities.escSweep.pwmTo)).toHaveValue(1200);
});
