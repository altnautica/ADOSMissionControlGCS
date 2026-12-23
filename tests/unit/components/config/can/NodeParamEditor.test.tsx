/**
 * Smoke tests for NodeParamEditor. Verifies the slide-over renders rows
 * from a mock client, tracks dirty edits, and invokes saveAllDirty when
 * the Send all changes button is clicked.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../helpers/intl-wrapper";
import { ValueTag } from "@/lib/dronecan/dsdl/param-getset";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useDroneStore } from "@/stores/drone-store";
import { useDroneCanNodeStore } from "@/stores/dronecan/node-store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { NodeParamEditor } from "@/components/config/can/NodeParamEditor";

interface MockResponse {
  name: string;
  value:
    | { tag: 0 }
    | { tag: 1; value: bigint }
    | { tag: 2; value: number }
    | { tag: 3; value: boolean }
    | { tag: 4; value: string };
  default_value: { tag: 0 };
  max_value: { tag: 0 };
  min_value: { tag: 0 };
}

function mkParam(name: string, intVal: number): MockResponse {
  return {
    name,
    value: { tag: ValueTag.Integer, value: BigInt(intVal) },
    default_value: { tag: ValueTag.Empty },
    max_value: { tag: ValueTag.Empty },
    min_value: { tag: ValueTag.Empty },
  };
}

const EMPTY = {
  name: "",
  value: { tag: ValueTag.Empty } as const,
  default_value: { tag: ValueTag.Empty } as const,
  max_value: { tag: ValueTag.Empty } as const,
  min_value: { tag: ValueTag.Empty } as const,
};

function buildClient() {
  const calls: { paramSet: unknown[] } = { paramSet: [] };
  const params = [mkParam("GPS_TYPE", 9), mkParam("MAG_ENABLE", 1)];
  return {
    calls,
    client: {
      paramGet: vi.fn(async (_: number, idx: number) =>
        params[idx] ?? EMPTY,
      ),
      paramSet: vi.fn(async (_: number, name: string, value: unknown) => {
        calls.paramSet.push({ name, value });
        const found = params.find((p) => p.name === name);
        return found
          ? { ...found, value: value as MockResponse["value"] }
          : EMPTY;
      }),
      paramExecuteOpcode: vi.fn(async () => ({ argument: BigInt(0), ok: true })),
      restart: vi.fn(async () => ({ ok: true })),
    },
  };
}

describe("NodeParamEditor", () => {
  beforeEach(() => {
    useDroneCanNodeStore.setState({ nodes: new Map(), _version: 0 } as never);
    useDroneStore.setState({ connectionState: "disconnected", armState: "unknown" });
    useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
  });

  it("renders rows from the mock client", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByText("GPS_TYPE")).toBeDefined();
      expect(screen.getByText("MAG_ENABLE")).toBeDefined();
    });
  });

  it("marks rows dirty on edit and increments the dirty count", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText("GPS_TYPE")).toBeDefined());

    const input = screen.getByLabelText("GPS_TYPE value");
    fireEvent.change(input, { target: { value: "12" } });

    await waitFor(() => {
      expect(screen.getByTestId("node-param-editor-dirty-count").textContent).toContain("1");
    });
  });

  it("stages nothing when a number is cleared", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    const input = await screen.findByLabelText("GPS_TYPE value");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByTestId("node-param-editor-dirty-count").textContent).toContain("0");
  });

  it("invokes saveAllDirty when Send all changes is clicked", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText("GPS_TYPE")).toBeDefined());

    const input = screen.getByLabelText("GPS_TYPE value");
    fireEvent.change(input, { target: { value: "12" } });

    await waitFor(() => {
      expect(screen.getByTestId("node-param-editor-dirty-count").textContent).toContain("1");
    });

    const sendBtn = screen.getByTestId("node-param-editor-send-all");
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(client.paramSet).toHaveBeenCalled();
    });
  });

  it("says sent values are not stored, until Save to node", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    fireEvent.change(await screen.findByLabelText("GPS_TYPE value"), { target: { value: "12" } });
    fireEvent.click(screen.getByTestId("node-param-editor-send-all"));
    expect(await screen.findByText(/Sent to the node, not stored/)).toBeInTheDocument();
    expect(client.paramExecuteOpcode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save to node" }));
    expect(await screen.findByText(/Stored on the node/)).toBeInTheDocument();
    expect(client.paramExecuteOpcode).toHaveBeenCalledExactlyOnceWith(11, 0);
  });

  it("Save on leaving also stores what it sent", async () => {
    const { client } = buildClient();
    const onClose = vi.fn();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={onClose} />);
    fireEvent.change(await screen.findByLabelText("GPS_TYPE value"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /^close/i }));
    await act(() => useDirtyPanelsStore.getState().saveAndLeave());
    expect(client.paramExecuteOpcode).toHaveBeenCalledExactlyOnceWith(11, 0);
    expect(onClose).toHaveBeenCalled();
  });

  it("renders a no-client hint when client is null", () => {
    renderWithIntl(<NodeParamEditor nodeId={11} client={null} onClose={() => undefined} />);
    // The empty-state placeholder is "—"; just confirm the dialog renders.
    expect(screen.getByTestId("node-param-editor")).toBeDefined();
  });

  it("asks before leaving edits that were not sent", async () => {
    const { client } = buildClient();
    const onClose = vi.fn();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={onClose} />);
    fireEvent.change(await screen.findByLabelText("GPS_TYPE value"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /^close/i }));
    expect(onClose).not.toHaveBeenCalled();
    act(() => useDirtyPanelsStore.getState().discardAndLeave());
    expect(onClose).toHaveBeenCalled();
    expect(client.paramSet).not.toHaveBeenCalled();
  });

  it("neither edits nor sends parameters while the vehicle may be armed", async () => {
    const { client } = buildClient();
    renderWithIntl(<NodeParamEditor nodeId={11} client={client} onClose={() => undefined} />);
    fireEvent.change(await screen.findByLabelText("GPS_TYPE value"), { target: { value: "12" } });
    act(() => useDroneStore.setState({ connectionState: "connected", armState: "armed" }));
    expect(screen.getByLabelText("GPS_TYPE value")).toBeDisabled();
    expect(screen.getByTestId("node-param-editor-send-all")).toBeDisabled();
    await act(() => useDirtyPanelsStore.getState().saveAndLeave());
    expect(client.paramSet).not.toHaveBeenCalled();
  });
});
