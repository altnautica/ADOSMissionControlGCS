/**
 * Tests for the node Settings "Video" page: the read-only
 * multi-stream camera list vs the single-camera fallback, and the writable
 * encode fields over the shared config writer.
 *
 * The radio half of `video.*` lives on the Radio page now, so this page must
 * render NO `video.wfb.*` field — pinned below, because leaving one behind
 * would give the two pages competing writers for the same key.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { editAndSave, renderSettingsPage } from "../helpers/settings-form";

import {
  VideoSection,
  parseCameraLegs,
} from "@/components/command/settings/VideoSection";

afterEach(() => {
  vi.restoreAllMocks();
});

const BASE_CONFIG = {
  cameras: [],
  video: {
    camera: {
      source: "csi",
      codec: "h264",
      width: 1280,
      height: 720,
      fps: 30,
      bitrate_kbps: 4000,
    },
    wfb: {
      channel: 149,
      tx_power_dbm: 5,
      wfb_link_preset: "conservative",
      band: "u-nii-3",
      auto_hop_enabled: true,
      adaptive_bitrate_enabled: true,
    },
  },
};

const MULTI_CONFIG = {
  ...BASE_CONFIG,
  cameras: [
    {
      id: "main",
      role: "primary",
      source: "rtsp://192.168.144.25:8554/main.264",
      codec: "h264",
      width: 1920,
      height: 1080,
      fps: 30,
    },
    { id: "ir", source: "rtsp://192.168.144.25:8554/video2", enabled: false },
    {
      id: "down",
      source: "/dev/video2",
      capture: true,
      format: "gray8",
      exposure_us: 4000,
      gain: 2,
      trigger: "hub",
    },
  ],
};

function renderSection(config: Record<string, unknown> | null = BASE_CONFIG) {
  const setValue = vi.fn(async () => {});
  renderSettingsPage(<VideoSection />, { config, setValue });
  return { setValue };
}

describe("parseCameraLegs", () => {
  it("distinguishes no-list from an empty list and keeps entries defensive", () => {
    expect(parseCameraLegs(null)).toBeNull();
    expect(parseCameraLegs({ video: {} })).toBeNull();
    // The retired `video.cameras` list is not the camera list.
    expect(parseCameraLegs({ video: { cameras: MULTI_CONFIG.cameras } })).toBeNull();
    expect(parseCameraLegs(BASE_CONFIG)).toEqual([]);
    const legs = parseCameraLegs(MULTI_CONFIG)!;
    expect(legs).toHaveLength(3);
    expect(legs[0].id).toBe("main");
    expect(legs[0].enabled).toBe(true);
    expect(legs[0].capture).toBe(false);
    expect(legs[1].enabled).toBe(false);
    expect(legs[1].width).toBeNull();
    expect(legs[2]).toMatchObject({
      capture: true,
      format: "gray8",
      exposure_us: 4000,
      gain: 2,
      trigger: "hub",
    });
  });
});

describe("VideoSection scope", () => {
  it("renders no radio field at all — that surface moved to the Radio page", () => {
    renderSection();
    for (const label of [
      "Video radio link (WFB)",
      "Link preset",
      "Frequency band",
      "Automatic channel hopping",
      "Adaptive bitrate",
      "Channel",
      "TX power (dBm)",
    ]) {
      expect(screen.queryByText(label)).toBeNull();
    }
  });
});

describe("VideoSection camera streams", () => {
  it("renders the single camera block when no multi-stream list is declared", () => {
    renderSection();
    expect(screen.getByText("csi")).toBeTruthy();
    expect(screen.getByText("1280×720 @ 30 fps")).toBeTruthy();
  });

  it("renders the persisted multi-stream legs verbatim", () => {
    renderSection(MULTI_CONFIG);
    expect(screen.getByText("main")).toBeTruthy();
    expect(screen.getByText("ir")).toBeTruthy();
    expect(screen.getByText(/rtsp:\/\/192\.168\.144\.25:8554\/main\.264/)).toBeTruthy();
    expect(screen.getByText("disabled")).toBeTruthy();
    expect(screen.getByText("Captured")).toBeTruthy();
    expect(screen.getByText(/gray8 4000 µs gain 2 trigger hub/)).toBeTruthy();
  });

  it("offers no camera-block writers the multi-stream pipeline never reads", () => {
    renderSection(MULTI_CONFIG);
    expect(screen.queryByLabelText("Encode bitrate (kbps)")).toBeNull();
    expect(screen.queryByLabelText("Rotation")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("VideoSection writable fields", () => {
  it("writes the encode bitrate through the shared config writer", async () => {
    const { setValue } = renderSection();
    editAndSave("Encode bitrate (kbps)", "6000");
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith("video.camera.bitrate_kbps", "6000"),
    );
  });

  it("offers no wire codec control, since the encoder sends H.264 only", () => {
    renderSection();
    expect(screen.queryByLabelText("Wire codec preference")).toBeNull();
    expect(screen.queryByText("H.265")).toBeNull();
  });
});
