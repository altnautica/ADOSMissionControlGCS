/**
 * @license GPL-3.0-only
 *
 * The bridges own every vehicle link, so nothing that draws may unmount them:
 * not a banner, and not the whole visual shell. A bridge that throws takes
 * down only itself, and comes back.
 */

import { useEffect } from "react";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  pathname: "/",
  shellBroken: false,
  bridgeMounts: 0,
  bridgeUnmounts: 0,
}));

vi.mock("../ShellBridges", () => ({
  ShellBridges: function Bridges() {
    useEffect(() => {
      h.bridgeMounts++;
      return () => void h.bridgeUnmounts++;
    }, []);
    return null;
  },
}));
vi.mock("../CommandShell", () => ({
  CommandShell: ({ children }: { children: React.ReactNode }) => {
    if (h.shellBroken) throw new Error("render failed");
    return <main>{children}</main>;
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));
vi.mock("@/components/command/FleetMembersBridge", () => ({ FleetMembersBridge: () => null }));
vi.mock("@/components/command/VisionDetectionsBridge", () => ({ VisionDetectionsBridge: () => null }));
vi.mock("@/components/history/StorageFailureAlerts", () => ({ StorageFailureAlerts: () => null }));
vi.mock("@/components/plugins/install-dialog/use-plugin-lifecycle-ui", () => ({
  PluginLifecycleUiHost: () => {
    throw new Error("plugin host failed");
  },
}));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { BOUNDARY_RETRY_MS, RetryingErrorBoundary } from "@/components/ui/RetryingErrorBoundary";
import { AppShell } from "../AppShell";

beforeEach(() => {
  h.pathname = "/";
  h.shellBroken = false;
  h.bridgeMounts = 0;
  h.bridgeUnmounts = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AppShell", () => {
  it("gives a video window neither the vehicle links nor the navigation", () => {
    h.pathname = "/popout/drone-0001";
    renderWithIntl(<AppShell>picture</AppShell>);
    expect(screen.getByText("picture").tagName).not.toBe("MAIN");
    expect(h.bridgeMounts).toBe(0);
  });

  it("keeps the bridges mounted while the visual shell is down, and brings it back", () => {
    const view = renderWithIntl(<AppShell>page</AppShell>);
    expect(screen.getByText("page")).toBeTruthy();

    h.shellBroken = true;
    view.rerender(<AppShell>page two</AppShell>);
    expect(screen.queryByText("page two")).toBeNull();
    expect(h).toMatchObject({ bridgeMounts: 1, bridgeUnmounts: 0 });

    h.shellBroken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("page two")).toBeTruthy();
    expect(h).toMatchObject({ bridgeMounts: 1, bridgeUnmounts: 0 });
  });
});

describe("RetryingErrorBoundary", () => {
  it("shows its fallback and tries the children again on its own", () => {
    vi.useFakeTimers();
    let broken = true;
    function Readout() {
      if (broken) throw new Error("bad reading");
      return <p>readout</p>;
    }
    renderWithIntl(
      <RetryingErrorBoundary label="readout" fallback={<p>down</p>}>
        <Readout />
      </RetryingErrorBoundary>,
    );
    expect(screen.getByText("down")).toBeTruthy();
    // Still broken at the first retry: it keeps trying.
    act(() => void vi.advanceTimersByTime(BOUNDARY_RETRY_MS));
    expect(screen.getByText("down")).toBeTruthy();
    broken = false;
    act(() => void vi.advanceTimersByTime(BOUNDARY_RETRY_MS));
    expect(screen.getByText("readout")).toBeTruthy();
  });
});
