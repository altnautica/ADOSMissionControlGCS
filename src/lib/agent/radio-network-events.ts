/**
 * @module agent/radio-network-events
 * @description Pure mapping from the durable-store radio/network event
 * rows to a human-readable activity item the Radio / Network Health panel
 * renders. Keeps the wording + severity logic out of the store and the
 * component so it can be unit-tested in isolation.
 *
 * The agent emits these discrete event kinds (kind=events) for the radio
 * and onboard-network self-heal surfaces:
 *
 *   radio.reg_reasserted     the global regulatory domain was re-pinned off
 *                            the adapter EEPROM country
 *   radio.reg_gate           a reg-gate verdict: ok / blocked (the radio
 *                            parks and retries) / failed (the escape hatch
 *                            let the bring-up proceed anyway)
 *   radio.bind               a bind session opened (not a pairing outcome)
 *   radio.bind_failed        a bind session ended without pairing, with a
 *                            reason enum
 *   radio.rf_unverified      TX advancing while reception is absent
 *                            (state=entry), or that state clearing
 *                            (state=clear)
 *   network.wifi_reassociated the onboard-WiFi self-heal re-associated the
 *                            management interface
 *
 * @license GPL-3.0-only
 */

import type { EventsRow } from "./agent-client/logging";

/** Severity buckets, mapped 1:1 onto the dark-theme status colors. */
export type RadioEventSeverity = "success" | "warning" | "error";

/** The event kinds this surface queries + renders. The store passes this
 * exact list to `client.logging.query({ event_kind })`. */
export const RADIO_NETWORK_EVENT_KINDS = [
  "radio.reg_reasserted",
  "radio.reg_gate",
  "radio.bind",
  "radio.bind_failed",
  "radio.rf_unverified",
  "network.wifi_reassociated",
] as const;

export type RadioNetworkEventKind = (typeof RADIO_NETWORK_EVENT_KINDS)[number];

/** A line under `command.radioNetworkHealthPanel.event`, with what it names. */
export interface RadioEventText {
  key: string;
  values?: Record<string, string | number>;
}

/** One rendered activity row. */
export interface RadioNetworkActivity {
  /** React key + dedupe key. */
  id: string;
  /** The originating event kind. */
  kind: string;
  /** ISO-8601 timestamp the agent stamped on the event. */
  ts: string;
  /** Microsecond sort key (newest first). */
  tsUs: number;
  /** What happened, in one line. */
  text: RadioEventText;
  severity: RadioEventSeverity;
}

function str(data: Record<string, unknown> | undefined, key: string): string | null {
  const v = data?.[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

function num(data: Record<string, unknown> | undefined, key: string): number | null {
  const v = data?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Name one event kind and say how serious it is. The `data` block is
 * whatever the agent attached; every read is defensive so a sparse or
 * forward-versioned payload still renders a sensible line. */
export function describeRadioNetworkEvent(
  kind: string,
  data: Record<string, unknown> | undefined,
): { text: RadioEventText; severity: RadioEventSeverity } {
  switch (kind) {
    case "radio.reg_reasserted": {
      const from = str(data, "from_country");
      const to = str(data, "to_country");
      if (from && to) {
        return {
          text: { key: "regionResetFromTo", values: { from, to } },
          severity: data?.["channel_permitted"] === false ? "warning" : "success",
        };
      }
      return { text: to ? { key: "regionResetTo", values: { to } } : { key: "regionReset" }, severity: "success" };
    }

    case "radio.reg_gate": {
      const result = str(data, "result");
      const reason = str(data, "reason") ?? "other";
      if (result === "ok") {
        return { text: { key: str(data, "stage") === "domain" ? "regionApplied" : "channelAllowed" }, severity: "success" };
      }
      if (result === "blocked") return { text: { key: "transmitRefused", values: { reason } }, severity: "warning" };
      if (result === "failed") return { text: { key: "transmitAnyway", values: { reason } }, severity: "warning" };
      // A verdict this build does not know: say what arrived, claim nothing.
      return { text: { key: "regionCheck", values: { result: result ?? "?" } }, severity: "warning" };
    }

    // The agent emits `radio.bind` when a session OPENS; it is not evidence
    // the pairing succeeded. A failed session follows as `radio.bind_failed`.
    case "radio.bind":
      return { text: { key: "pairingStarted" }, severity: "success" };

    case "radio.bind_failed":
      return { text: { key: "pairingFailed", values: { reason: str(data, "reason") ?? "other" } }, severity: "error" };

    case "radio.rf_unverified": {
      if (str(data, "state") === "clear") return { text: { key: "signalConfirmed" }, severity: "success" };
      // state=entry (or absent): TX advancing with no received-side signal.
      const speed = num(data, "usb_speed_mbps");
      return {
        text: speed != null ? { key: "signalUnconfirmedUsb", values: { speed } } : { key: "signalUnconfirmed" },
        severity: "error",
      };
    }

    case "network.wifi_reassociated": {
      const failures = num(data, "consecutive_failures");
      return {
        text: failures != null && failures > 0
          ? { key: "wifiReconnectedAfter", values: { failures } }
          : { key: "wifiReconnected" },
        severity: "warning",
      };
    }

    default:
      return { text: { key: "other", values: { kind } }, severity: "warning" };
  }
}

/** Coerce one durable-store `EventsRow` into a rendered activity item. */
export function toRadioNetworkActivity(
  row: EventsRow,
  idx: number,
): RadioNetworkActivity {
  const { text, severity } = describeRadioNetworkEvent(row.kind, row.data);
  // The store sorts on tsUs; a stable id keeps React keys steady within a
  // page even when two events share a microsecond stamp.
  const id = `${row.kind}-${row.ts_us}-${idx}`;
  return {
    id,
    kind: row.kind,
    ts: row.ts,
    tsUs: typeof row.ts_us === "number" && Number.isFinite(row.ts_us) ? row.ts_us : 0,
    text,
    severity,
  };
}

/** Map a raw event envelope's rows to sorted activity items (newest
 * first), capped at `max`. */
export function mapRadioNetworkEvents(
  rows: EventsRow[],
  max: number,
): RadioNetworkActivity[] {
  const items = rows.map((row, i) => toRadioNetworkActivity(row, i));
  items.sort((a, b) => b.tsUs - a.tsUs);
  return items.slice(0, max);
}
