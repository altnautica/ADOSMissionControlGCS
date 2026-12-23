/**
 * The bus page offers which motors and servos go over CAN, and the wheel over
 * a node's new number scrolls instead of changing it.
 * @license GPL-3.0-only
 */

import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import messages from "../../../../../locales/en.json";
import { IntlWrapper, renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDroneStore } from "@/stores/drone-store";
import { invalidateParamList } from "@/stores/param-list-cache";
import { ValueTag } from "@/lib/dronecan/dsdl/param-getset";
import { NodeParamEditor } from "../NodeParamEditor";
import { useBusSetup } from "../use-bus-setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  invalidateParamList();
  useDroneStore.setState({ armState: "unknown", connectionState: "disconnected" });
});

it("offers the motors and servos a CAN port drives", async () => {
  const protocol = new MockProtocol("ardupilot-copter");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  const { result } = renderHook(() => useBusSetup(true), { wrapper: IntlWrapper });
  await waitFor(() => expect(result.current.model.values.get("CAN_D1_UC_ESC_BM")).toBe(0));
  expect(result.current.fields.can1.map((f) => f.param)).toEqual(expect.arrayContaining(["CAN_D1_UC_ESC_BM", "CAN_D1_UC_SRV_BM"]));
});

it("does not change a new node number with the wheel", async () => {
  useDroneStore.setState({ armState: "disarmed", connectionState: "connected" });
  const empty = { tag: ValueTag.Empty } as const;
  const client = {
    paramGet: async (_node: number, index: number) => ({
      name: index === 0 ? "CAN_NODE" : "",
      value: index === 0 ? { tag: ValueTag.Integer, value: 20n } : empty,
      default_value: empty, min_value: empty, max_value: empty,
    }),
  };
  renderWithIntl(<NodeParamEditor nodeId={20} client={client as never} onClose={() => {}} />);
  await act(async () => {});
  const text = messages.canConfig.nodeParamEditor.quickActions;
  const open = screen.getByRole("button", { name: text.changeNodeId });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  const field = screen.getByRole("spinbutton", { name: text.newNodeIdLabel });
  field.focus();
  fireEvent.wheel(field, { deltaY: 100 });
  expect(document.activeElement).not.toBe(field);
});
