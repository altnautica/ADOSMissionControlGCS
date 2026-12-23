/**
 * The ground station's radio setup keeps saying why arming is refused after a
 * save: the reason comes from the station, not from the save having worked.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({ getGroundInput: vi.fn(), setGroundRc: vi.fn() }));
vi.mock("@/lib/api/ground-station-api", () => ({ groundStationApiFromAgent: () => api }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { RC_DEFAULTS } from "@/lib/input/rc-pad";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { RcTransmitterCard } from "../RcTransmitterCard";

beforeEach(() => {
  vi.useFakeTimers();
  useAgentConnectionStore.setState({ agentUrl: "http://station.local:8080", apiKey: "k" });
  api.getGroundInput.mockResolvedValue({ rc: RC_DEFAULTS, rc_arm_block: "throttle_not_centred" });
  api.setGroundRc.mockImplementation(async (rc: unknown) => ({ ok: true, rc }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAgentConnectionStore.setState({ agentUrl: null, apiKey: null });
});

it("a save does not clear the reason; the station does", async () => {
  await act(async () => void renderWithIntl(<RcTransmitterCard target="station" />));
  expect(screen.getByTestId("rc-arm-block")).toBeInTheDocument();
  await act(async () => void fireEvent.click(screen.getByTestId("rc-reset")));
  expect(api.setGroundRc).toHaveBeenCalledOnce();
  expect(screen.getByTestId("rc-arm-block")).toBeInTheDocument();

  api.getGroundInput.mockResolvedValue({ rc: RC_DEFAULTS, rc_arm_block: null });
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(screen.queryByTestId("rc-arm-block")).toBeNull();
});
