/**
 * The diagnostics panel turns on frame hex logging for the selected link only
 * while the Frames tab is open, and moves it with the selection.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl as render } from "../helpers/intl-wrapper";
import { selectTestProtocol } from "../helpers/selected-drone";
import { DiagnosticsPage } from "@/components/diagnostics/DiagnosticsPage";

vi.mock("@/components/diagnostics/EventTimeline", () => ({ EventTimeline: () => null }));
vi.mock("@/components/diagnostics/MessageRatePanel", () => ({ MessageRatePanel: () => null }));
vi.mock("@/components/diagnostics/FrameInspector", () => ({ FrameInspector: () => null }));
vi.mock("@/components/diagnostics/CommandQueuePanel", () => ({ CommandQueuePanel: () => null }));
vi.mock("@/components/diagnostics/RingBufferPanel", () => ({ RingBufferPanel: () => null }));
vi.mock("@/components/diagnostics/PerformancePanel", () => ({ PerformancePanel: () => null }));

afterEach(() => selectTestProtocol(null));

function fakeLink(facets: object = {}) {
  const link = {
    facets,
    diagnosticsEnabled: false,
    setDiagnosticsEnabled(enabled: boolean) {
      link.diagnosticsEnabled = enabled;
    },
  };
  return link;
}

describe("DiagnosticsPage frame logging", () => {
  it("follows a drone switch while the Frames tab is open", () => {
    const first = fakeLink();
    const second = fakeLink();
    selectTestProtocol(first, {}, "d1");
    render(<DiagnosticsPage />);
    fireEvent.click(screen.getByRole("tab", { name: /frames/i }));
    expect(first.diagnosticsEnabled).toBe(true);

    act(() => selectTestProtocol(second, {}, "d2"));
    expect(second.diagnosticsEnabled).toBe(true);
    expect(first.diagnosticsEnabled).toBe(false);
  });

  it("enables logging on a link that connects after the tab opened", () => {
    selectTestProtocol(null);
    render(<DiagnosticsPage />);
    fireEvent.click(screen.getByRole("tab", { name: /frames/i }));

    const late = fakeLink();
    act(() => selectTestProtocol(late));
    expect(late.diagnosticsEnabled).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: /events/i }));
    expect(late.diagnosticsEnabled).toBe(false);
  });

  it("leaves the Frames tab when an MSP link, which logs no frames, is selected", () => {
    selectTestProtocol(fakeLink(), {}, "d1");
    render(<DiagnosticsPage />);
    fireEvent.click(screen.getByRole("tab", { name: /frames/i }));

    const msp = fakeLink({ msp: {} });
    act(() => selectTestProtocol(msp, {}, "d2"));
    expect(screen.queryByRole("tab", { name: /frames|rates/i })).toBeNull();
    expect(screen.getByRole("tab", { name: /events/i })).toHaveAttribute("aria-selected", "true");
    expect(msp.diagnosticsEnabled).toBe(false);
  });
});
