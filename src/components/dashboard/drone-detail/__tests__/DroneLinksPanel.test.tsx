/**
 * @license GPL-3.0-only
 *
 * The Links panel lists every link a drone holds, marks the primary, and its
 * remove button detaches that link through the drone manager. Removing the
 * primary link asks first, and removing the last one goes through the
 * disconnect guard instead of dropping the drone.
 */

import { useEffect } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("next-intl", () => ({
  useTranslations: () => (k: string, v?: Record<string, unknown>) =>
    v ? `${k}:${Object.values(v).join(",")}` : k,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { DroneLinksPanel } from "../DroneLinksPanel";
import { useDisconnectGuard } from "@/hooks/use-disconnect-guard";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import type { DroneProtocol, LinkInfo } from "@/lib/protocol/types";

const now = Date.now();
const LINKS: LinkInfo[] = [
  { id: "l1", type: "webserial", label: "USB", isConnected: true, connectedAt: now, lastByteAt: now, isPrimary: true },
  { id: "l2", type: "websocket", label: "Wi-Fi", isConnected: true, connectedAt: now, lastByteAt: 0, isPrimary: false },
];

const detach = vi.fn(async () => {});
const disconnect = vi.fn();

function setLinks(links: LinkInfo[]) {
  const drone = { id: "fc:a", name: "Alpha", protocol: { linkInfo: links } as unknown as DroneProtocol } as ManagedDrone;
  useDroneManager.setState({ drones: new Map([["fc:a", drone]]) });
}

beforeEach(() => {
  detach.mockClear();
  disconnect.mockClear();
  setLinks(LINKS);
  useDroneManager.setState({ selectedDroneId: "fc:a", detachLinkFromDrone: detach, disconnectDrone: disconnect });
  useDroneStore.setState({ armState: "disarmed" });
  useParamSafetyStore.getState().clear();
});

/** The app shell's end of a disconnect request. */
function GuardedPanel() {
  const { requestDisconnect, armedDrone, guardDroneId } = useDisconnectGuard();
  useEffect(() => {
    const handler = (e: Event) => requestDisconnect((e as CustomEvent<string>).detail);
    window.addEventListener("request-disconnect", handler);
    return () => window.removeEventListener("request-disconnect", handler);
  }, [requestDisconnect]);
  return (
    <>
      <DroneLinksPanel droneId="fc:a" />
      {armedDrone && <p>armed guard {armedDrone.id}</p>}
      {guardDroneId && <p>unsaved guard</p>}
    </>
  );
}

describe("DroneLinksPanel", () => {
  it("lists both links with the primary badge", () => {
    render(<DroneLinksPanel droneId="fc:a" />);
    expect(screen.getByText("USB")).toBeTruthy();
    expect(screen.getByText("Wi-Fi")).toBeTruthy();
    expect(screen.getAllByText("primary")).toHaveLength(1);
    expect(screen.getByText("noData")).toBeTruthy();
  });

  it("removes a link through detachLinkFromDrone", () => {
    render(<DroneLinksPanel droneId="fc:a" />);
    fireEvent.click(screen.getByRole("button", { name: "remove:Wi-Fi" }));
    expect(detach).toHaveBeenCalledWith("fc:a", "l2");
  });

  it("asks before removing the primary link", () => {
    render(<DroneLinksPanel droneId="fc:a" />);
    fireEvent.click(screen.getByRole("button", { name: "remove:USB" }));
    expect(detach).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "removePrimaryConfirm" }));
    expect(detach).toHaveBeenCalledWith("fc:a", "l1");
  });

  it("raises the armed guard when the last link of an armed drone is removed", () => {
    setLinks([LINKS[0]]);
    useDroneStore.setState({ armState: "armed" });
    render(<GuardedPanel />);
    fireEvent.click(screen.getByRole("button", { name: "remove:USB" }));
    expect(screen.getByText("armed guard fc:a")).toBeTruthy();
    expect(detach).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("raises the unsaved-parameter guard when the last link of a disarmed drone is removed", () => {
    setLinks([LINKS[0]]);
    useParamSafetyStore.getState().trackWrites("fc:a", [{ paramName: "ATC_RAT_RLL_P", oldValue: 0.1, newValue: 0.2, panel: "pid" }]);
    render(<GuardedPanel />);
    fireEvent.click(screen.getByRole("button", { name: "remove:USB" }));
    expect(screen.getByText("unsaved guard")).toBeTruthy();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("raises the guard when the other link drops while the primary confirmation is open", () => {
    useDroneStore.setState({ armState: "armed" });
    render(<GuardedPanel />);
    fireEvent.click(screen.getByRole("button", { name: "remove:USB" }));
    setLinks([LINKS[0]]);
    fireEvent.click(screen.getByRole("button", { name: "removePrimaryConfirm" }));
    expect(screen.getByText("armed guard fc:a")).toBeTruthy();
    expect(detach).not.toHaveBeenCalled();
  });

  it("renders nothing for a drone without links", () => {
    const { container } = render(<DroneLinksPanel droneId="fc:missing" />);
    expect(container.firstChild).toBeNull();
  });
});
