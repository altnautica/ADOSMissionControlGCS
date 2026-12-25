/**
 * @license GPL-3.0-only
 *
 * Switching away from an armed drone with no RC transmitter ends in its
 * link-loss action, so the operator is asked first. The question must not
 * itself silence this station: sticks and heartbeats keep going while it is
 * open, and the selection moves only on a yes that still applies.
 */

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/ground-station/ws-ticket-mint", () => ({ mintWsTicket: async () => null }));

import { PilotLeaveDialog } from "@/components/indicators/PilotLeaveDialog";
import { ToastProvider } from "@/components/ui/toast";
import {
  connectPilotStream,
  handlePilotServerFrame,
  sendPilotInput,
  setPilotSender,
  usePilotLinkStore,
  type PilotStreamConnection,
} from "@/lib/input/pilot-stream";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { usePilotLeaveStore } from "@/stores/pilot-leave-store";
import messages from "../../../../locales/en.json";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";

const text = messages.panelCommit.pilotLeave;
const DRONE = "drone-norc";
const NEXT = "drone-next";

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket;
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  constructor() {
    FakeSocket.last = this;
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
  }
  /** Open, with the keepalive the agent sends once a second. */
  accept(): void {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.(new Event("open"));
    setInterval(() => {
      if (this.readyState === FakeSocket.OPEN) this.onmessage?.({ data: '{"kind":"keepalive"}' } as MessageEvent);
    }, 1000);
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.({ code: 1006, reason: "" } as CloseEvent);
  }
}

let conn: PilotStreamConnection;
const select = (id: string | null, onSelected?: () => void) =>
  act(() => useDroneManager.getState().selectDrone(id, onSelected));
const selected = () => useDroneManager.getState().selectedDroneId;
const answer = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  const drone = (id: string, name: string) => ({ id, name }) as ManagedDrone;
  useDroneManager.setState({
    drones: new Map([
      [DRONE, drone(DRONE, "Hangar Quad")],
      [NEXT, drone(NEXT, "Field Quad")],
    ]),
    selectedDroneId: DRONE,
  });
  conn = connectPilotStream({ droneId: DRONE, agentUrl: "http://agent.test", apiKey: null });
  await vi.advanceTimersByTimeAsync(0);
  FakeSocket.last.accept();
  handlePilotServerFrame(DRONE, {
    kind: "pilot",
    data: { owner: "pilot", control_mode: "ados", armed: true, rc_receiver: "absent" },
  });
  renderWithIntl(
    <ToastProvider>
      <PilotLeaveDialog />
    </ToastProvider>,
  );
});

afterEach(() => {
  cleanup();
  conn.close();
  setPilotSender(null);
  usePilotLeaveStore.setState({ pending: null });
  usePilotLinkStore.getState().set({ streaming: false, framesSent: 0, agentFor: null, controlMode: null });
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("leaving an armed drone with no RC", () => {
  it("keeps stick frames and heartbeats going while it asks, and a cancel changes nothing", async () => {
    // A native dialog would stop the page: it must never be the one asking.
    const native = vi.fn(() => true);
    vi.stubGlobal("confirm", native);
    const after = vi.fn();
    select(NEXT, after);
    expect(screen.getByText(text.title.replace("{name}", "Hangar Quad"))).toBeTruthy();
    expect(selected()).toBe(DRONE);

    const stream = FakeSocket.last;
    stream.sent = [];
    const sticks = setInterval(() => sendPilotInput([0, 0.5, 0, 0], 0), 20);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    clearInterval(sticks);
    // Stick frames stand in for the heartbeat; with the sticks idle it beats.
    act(() => usePilotLinkStore.getState().set({ streaming: false }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(FakeSocket.last).toBe(stream);
    const ops = FakeSocket.last.sent.map((f) => f.op);
    expect(ops.filter((op) => op === "input").length).toBeGreaterThan(100);
    expect(ops.filter((op) => op === "hb").length).toBeGreaterThanOrEqual(2);

    answer(messages.common.cancel);
    expect(selected()).toBe(DRONE);
    expect(after).not.toHaveBeenCalled();
    expect(native).not.toHaveBeenCalled();
    expect(FakeSocket.last.sent.some((f) => f.op === "bye")).toBe(false);
  });

  it("switches on a yes, and only then runs what follows", () => {
    const after = vi.fn(() => expect(selected()).toBe(NEXT));
    select(NEXT, after);
    expect(after).not.toHaveBeenCalled();
    answer(text.confirm);
    expect(selected()).toBe(NEXT);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("answers for the switch that was asked, not one requested meanwhile", () => {
    const second = vi.fn();
    select(NEXT);
    select(null, second);
    answer(text.confirm);
    expect(selected()).toBe(NEXT);
    expect(second).not.toHaveBeenCalled();
  });

  it.each([
    ["the drone being switched to", () => useDroneManager.setState((s) => ({ drones: new Map([...s.drones].filter(([id]) => id !== NEXT)) }))],
    ["the link to the drone being left", () => FakeSocket.last.drop()],
  ])("drops the switch when %s has gone, and says so", (_what, lose) => {
    const after = vi.fn();
    select(NEXT, after);
    act(lose);
    answer(text.confirm);
    expect(selected()).toBe(DRONE);
    expect(after).not.toHaveBeenCalled();
    expect(screen.getByText(text.changed)).toBeTruthy();
  });

  it("still lets the operator leave a drone whose link was already down", () => {
    act(() => FakeSocket.last.drop());
    select(NEXT);
    answer(text.confirm);
    expect(selected()).toBe(NEXT);
  });
});
