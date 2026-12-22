import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { Card } from "../card";
import { HelpTip } from "../help-tip";
import { Meter } from "../meter";
import { Slider } from "../slider";
import { Stat, StatRow, toneAbove } from "../stat";

afterEach(cleanup);

describe("readings nobody reported", () => {
  it("shows a dash and no fault colour for a missing value", () => {
    renderWithIntl(<StatRow label="Voltage" value={null} unit="V" tone="error" />);
    const value = screen.getByText("—");
    expect(value.className).not.toContain("status-error");
    expect(screen.queryByText("V")).toBeNull();
  });

  it("keeps a real zero", () => {
    renderWithIntl(<Stat label="Current" value={0} unit="A" />);
    expect(screen.getByText("0")).toBeTruthy();
  });

  it("draws an unknown level as a dash, not 0 %", () => {
    renderWithIntl(<Meter label="CPU" value={undefined} />);
    const meter = screen.getByRole("meter", { name: "CPU" });
    expect(meter.getAttribute("aria-valuenow")).toBeNull();
    expect(meter.getAttribute("aria-valuetext")).toBe("—");
  });
});

describe("meter bands", () => {
  const fill = (name: string) => screen.getByRole("meter", { name }).firstElementChild!.className;

  it("treats a full bar as bad for load and an empty bar as bad for charge", () => {
    renderWithIntl(
      <>
        <Meter label="load" value={95} />
        <Meter label="charge" value={95} badWhen="low" />
        <Meter label="flat" value={10} badWhen="low" />
        <Meter label="upload" value={95} badWhen="none" />
        <Meter label="old" value={95} stale />
      </>,
    );
    expect(fill("load")).toContain("bg-status-error");
    expect(fill("charge")).toContain("bg-accent-primary");
    expect(fill("flat")).toContain("bg-status-error");
    expect(fill("upload")).toContain("bg-accent-primary");
    expect(fill("old")).not.toContain("status");
  });

  it("never rates a critical threshold below the warning one", () => {
    expect(toneAbove(85, { warn: 80, crit: 70 })).toBe("error");
    expect(toneAbove(75, { warn: 80, crit: 70 })).toBe("default");
    expect(toneAbove(undefined, { warn: 1, crit: 2 })).toBe("muted");
  });
});

describe("Card", () => {
  it("replaces its content while empty and keeps it while stale", () => {
    const { rerender } = renderWithIntl(<Card title="Link" state="empty" emptyText="No link yet">live</Card>);
    expect(screen.getByText("No link yet")).toBeTruthy();
    expect(screen.queryByText("live")).toBeNull();
    rerender(<Card title="Link" state="stale">live</Card>);
    expect(screen.getByText("live")).toBeTruthy();
    expect(screen.getByText("Not current")).toBeTruthy();
  });

  it("leaves Enter on a control inside a clickable card to that control", () => {
    const open = vi.fn();
    renderWithIntl(
      <Card title="Drone" onClick={open}>
        <button type="button">Inner</button>
      </Card>,
    );
    fireEvent.keyDown(screen.getByText("Inner"), { key: "Enter" });
    expect(open).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Drone" }), { key: "Enter" });
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("HelpTip", () => {
  it("opens on press without pressing the card around it", () => {
    const open = vi.fn();
    renderWithIntl(
      <Card title="Drone" onClick={open}>
        <HelpTip subject="Return height">Climbs first.</HelpTip>
      </Card>,
    );
    fireEvent.click(screen.getByRole("button", { name: "About Return height" }));
    expect(screen.getByText("Climbs first.")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });
});

describe("Slider", () => {
  it("reports numbers and its accessible value", () => {
    const change = vi.fn();
    renderWithIntl(<Slider label="Speed" value={5} min={0} max={10} step={0.5} valueText="5 m/s" onChange={change} />);
    const input = screen.getByRole("slider", { name: "Speed" });
    expect(input.getAttribute("aria-valuetext")).toBe("5 m/s");
    fireEvent.change(input, { target: { value: "7.5" } });
    expect(change).toHaveBeenCalledWith(7.5);
  });
});
