/**
 * Radio / network activity wording. Each case mirrors what the agent emits:
 * `radio.bind` opens a session (it is not a pairing outcome), and a reg-gate
 * verdict is `ok` | `blocked` | `failed`.
 */

import { describe, expect, it } from "vitest";

import { createTranslator } from "next-intl";
import messages from "../../../../locales/en.json";
import { describeRadioNetworkEvent } from "../radio-network-events";

const t = createTranslator({ locale: "en", messages, namespace: "command.radioNetworkHealthPanel.event" }) as (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** The line an operator reads, and how serious it is. */
function summarizeRadioNetworkEvent(kind: string, data: Record<string, unknown>) {
  const { text, severity } = describeRadioNetworkEvent(kind, data);
  return { summary: t(text.key, text.values), severity };
}

describe("describeRadioNetworkEvent", () => {
  it("formats a reg re-pin with both countries and no leading em dash", () => {
    const { summary, severity } = summarizeRadioNetworkEvent(
      "radio.reg_reasserted",
      { from_country: "BO", to_country: "US", channel_permitted: true },
    );
    expect(summary).toBe("Radio region changed back from BO to US");
    expect(summary).not.toContain("—");
    expect(severity).toBe("success");
  });

  it("warns when a reg re-pin lands on a non-permitted channel", () => {
    const { severity } = summarizeRadioNetworkEvent("radio.reg_reasserted", {
      from_country: "BO",
      to_country: "US",
      channel_permitted: false,
    });
    expect(severity).toBe("warning");
  });

  it("maps a passing reg-gate verdict to success", () => {
    const { summary, severity } = summarizeRadioNetworkEvent("radio.reg_gate", {
      stage: "channel",
      result: "ok",
    });
    expect(summary).toBe("The radio region allows this channel");
    expect(severity).toBe("success");
  });

  it("maps a blocked reg-gate verdict to a warning", () => {
    const { summary, severity } = summarizeRadioNetworkEvent("radio.reg_gate", {
      result: "blocked",
      reason: "channel_not_enabled",
    });
    expect(summary).toBe("Not transmitting: the region does not allow this channel");
    expect(severity).toBe("warning");
  });

  it("never reports a failed reg-gate verdict as a success", () => {
    const { summary, severity } = summarizeRadioNetworkEvent("radio.reg_gate", {
      result: "failed",
      reason: "phy_override",
    });
    expect(summary).toBe("Transmitting anyway: the adapter keeps its own region");
    expect(severity).toBe("warning");
  });

  it("reports a bind session start, not a pairing success", () => {
    const { summary } = summarizeRadioNetworkEvent("radio.bind", {
      role: "gs",
      session_id: "s1",
    });
    expect(summary).toBe("Pairing started");
  });

  it("maps every bind_failed reason enum to a readable error line", () => {
    const cases: Array<[string, string]> = [
      ["no_tx_key", "this radio has no key to send"],
      ["reg_blocked", "the radio region does not allow transmitting"],
      ["no_peer", "no other radio was found"],
      ["no_peer_proof", "the other radio never answered with the new key"],
      ["stale_key", "no new key was sent"],
      ["timeout", "it took too long"],
      ["interrupted", "it was interrupted"],
      ["other", "unknown reason"],
    ];
    for (const [reason, text] of cases) {
      const { summary, severity } = summarizeRadioNetworkEvent(
        "radio.bind_failed",
        { reason },
      );
      expect(summary).toBe(`Pairing failed: ${text}`);
      expect(severity).toBe("error");
    }
  });

  it("falls back to a generic line for an unknown bind_failed reason", () => {
    const { summary } = summarizeRadioNetworkEvent("radio.bind_failed", {
      reason: "brand_new_token",
    });
    expect(summary).toBe("Pairing failed: unknown reason");
  });

  it("flags an rf_unverified entry as an error with the USB speed", () => {
    const { summary, severity } = summarizeRadioNetworkEvent(
      "radio.rf_unverified",
      { state: "entry", usb_speed_mbps: 480 },
    );
    expect(summary).toBe("Transmitting, but nothing comes back (USB at 480 Mbps)");
    expect(severity).toBe("error");
  });

  it("treats an rf_unverified clear as recovery", () => {
    const { summary, severity } = summarizeRadioNetworkEvent(
      "radio.rf_unverified",
      { state: "clear", episode_s: 42 },
    );
    expect(summary).toBe("Signal confirmed: the other end answers");
    expect(severity).toBe("success");
  });

  it("summarizes a WiFi self-heal with the failure count", () => {
    const { summary, severity } = summarizeRadioNetworkEvent(
      "network.wifi_reassociated",
      { consecutive_failures: 2 },
    );
    expect(summary).toBe("Onboard Wi-Fi reconnected after 2 failed checks");
    expect(severity).toBe("warning");
  });

  it("falls back to the raw kind for an unknown event", () => {
    const { summary } = summarizeRadioNetworkEvent("radio.future_kind", {});
    expect(summary).toBe("radio.future_kind");
  });
});
