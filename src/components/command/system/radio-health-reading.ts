/**
 * @module command/system/radio-health-reading
 * @description Pure derivations behind the radio / network health panel's
 * live indicators: operating region, channel lock, RF link, radio stack,
 * management link, reach-back and USB rehome. Each takes the node's reported
 * fields and returns the pill text, tone and any note, so the panel only
 * renders. An absent field never becomes a healthy reading.
 *
 * @license GPL-3.0-only
 */

import type { AgentCapabilities } from "@/lib/agent/feature-types";
import type { RadioState } from "@/lib/api/ground-station/types";
import type { RadioNetworkActivity } from "@/lib/agent/radio-network-events";
import { resolveRfLink } from "./rf-link-reading";

export type PillTone = "success" | "warning" | "error" | "muted";

/** A conditional pill: `value` null means the pill is not shown. */
export interface OptionalPill {
  value: string | null;
  tone: "warning" | "error" | "success";
  /** Explanatory line shown under the pills, or null. */
  note: string | null;
}

/** Translator over `command.radioHealthReading`. */
export type ReadingTranslator = (key: string, values?: Record<string, string | number>) => string;

const STACK_STATES = new Set(["ok", "no_injection", "unpaired", "no_bind_artifacts", "stack_incomplete"]);
const DIAG_STATES = new Set(["healthy", "searching", "deaf", "mis_keyed", "jammed", "no_peer"]);
const REPAIR_RUNGS = new Set(["reassert_reg", "renew_dhcp", "reconnect_wifi", "bounce_iface", "restart_backend", "exhausted"]);

/** The words for a WFB link-diagnosis verdict; an unknown one shows raw. */
export function linkDiagLabel(verdict: string, t: ReadingTranslator): string {
  return DIAG_STATES.has(verdict) ? t(`diag.${verdict}`) : verdict;
}

/**
 * Operating region and whether the link is pinned to its home channel. The
 * agent ships unrestricted (no region pinned); pinning a region restores the
 * strict regulatory gate. The explicit posture fields win, falling back to
 * the legacy `regDomain` for an agent that reports only that.
 */
export function regionReading(radio: RadioState | null, t: ReadingTranslator): { value: string; unrestricted: boolean } {
  const pinnedRegion = radio?.pinnedRegion ?? radio?.regDomain ?? null;
  const unrestricted =
    radio?.regPosture === "unrestricted" || (radio?.regPosture == null && !pinnedRegion);
  const homeChannel = radio?.homeChannel ?? null;
  const channel = radio?.channel ?? null;
  const pinned = homeChannel != null && channel != null && homeChannel === channel;
  const value = unrestricted
    ? t("unrestricted")
    : pinned
      ? t("regionPinned", { region: pinnedRegion ?? "" })
      : (pinnedRegion ?? t("unrestricted"));
  return { value, unrestricted };
}

/** Channel number, frequency and the channel acquirer's lock state. */
export function channelReading(radio: RadioState | null, t: ReadingTranslator): {
  value: string;
  tone: "success" | "warning" | "muted";
} {
  const channel = radio?.channel ?? null;
  const freq = radio?.freqMhz ?? null;
  const acquire = radio?.acquireState ?? null;
  const label =
    channel == null
      ? t("notReported")
      : freq == null ? t("channel", { channel }) : t("channelFreq", { channel, freq });
  const locked = radio?.channelLocked === true || acquire === "locked";
  const searching = acquire === "searching";
  return {
    value: `${label} / ${t(locked ? "locked" : searching ? "searching" : "noLock")}`,
    tone: locked ? "success" : searching ? "warning" : "muted",
  };
}

/**
 * RF link: transmitting with no reception proven. The radio's own verdict is
 * authoritative when it reports one; the inference (transmitting while the
 * channel acquirer has not locked, reinforced by the newest transmit-proof
 * episode in the event feed) runs only when it does not. The pill names its
 * basis so an inference is never read as a measurement.
 */
export function rfLinkReading(
  radio: RadioState | null,
  recentEvents: readonly RadioNetworkActivity[],
  t: ReadingTranslator,
): { value: string; tone: PillTone; title: string } {
  const txActive = radio?.txActive === true;
  const lastRfEvent = recentEvents.find((e) => e.kind === "radio.rf_unverified");
  const rf = resolveRfLink({
    reported: radio?.rfUnverified,
    txActive,
    acquireState: radio?.acquireState ?? null,
    channelLocked: radio?.channelLocked ?? null,
    eventUnverified: lastRfEvent != null && lastRfEvent.severity === "error",
  });
  const inferred = rf.source === "inferred";
  const value = rf.unverified ? t("rfUnverified") : txActive ? t("rfProven") : null;
  return {
    value: value === null ? t("rfIdle") : inferred ? t("inferred", { reading: value }) : value,
    tone: rf.unverified ? "error" : txActive ? "success" : "muted",
    title: t(inferred ? "rfInferredHelp" : "rfMeasuredHelp"),
  };
}

/** Radio stack state: "ok" is green, any other reported state warns. */
export function stackReading(state: AgentCapabilities["radioStackState"], t: ReadingTranslator): {
  value: string;
  tone: "success" | "warning";
} {
  return {
    value: state == null ? t("notReported") : STACK_STATES.has(state) ? t(`stack.${state}`) : state,
    tone: state === "ok" ? "success" : "warning",
  };
}

/**
 * Management link, the operator's path to the box. "degraded" means the link
 * is up but passes no traffic, rendered distinctly from healthy so a silent
 * dead path never reads as green. The note names the repair rung the guardian
 * is on.
 */
export function managementReading(link: AgentCapabilities["managementLink"], t: ReadingTranslator): OptionalPill {
  const state = link?.state;
  const value =
    state === "healthy" || state === "degraded" || state === "down" ? t(`management.${state}`) : null;
  const tone = state === "healthy" ? "success" : state === "degraded" ? "warning" : "error";
  const note =
    link?.repairing && link.lastRung
      ? t("managementRepair", {
          state: value ?? "",
          step: t(`rung.${REPAIR_RUNGS.has(link.lastRung) ? link.lastRung : "other"}`),
          iface: link.iface ? ` (${link.iface})` : "",
        })
      : null;
  return { value, tone, note };
}

/**
 * Reach-back: with the wired primary down the box falls back to a status-only
 * WiFi heartbeat (video and full telemetry do not flow over it). "primary" is
 * the normal state and shows no pill.
 */
export function reachbackReading(
  mode: AgentCapabilities["mgmtLinkMode"],
  failoverIface: AgentCapabilities["mgmtFailoverIface"],
  t: ReadingTranslator,
): OptionalPill {
  if (mode === "wifi_heartbeat") {
    return {
      value: `${t("reachWifi")}${failoverIface ? ` (${failoverIface})` : ""}`,
      tone: "warning",
      note: t("reachWifiNote"),
    };
  }
  if (mode === "none") {
    return {
      value: t("reachNone"),
      tone: "error",
      note: t("reachNoneNote"),
    };
  }
  return { value: null, tone: "warning", note: null };
}

/**
 * USB rehome: the agent unbind/rebind-recovers a WFB adapter stuck on a slow
 * USB port. "idle" shows no pill; the other states warrant attention.
 */
export function rehomeReading(
  state: AgentCapabilities["usbRehomeState"],
  attempts: AgentCapabilities["usbRehomeAttempts"],
  t: ReadingTranslator,
): OptionalPill {
  if (state === "rehoming") {
    const value =
      typeof attempts === "number" && attempts > 0
        ? t("rehomingAttempt", { attempts })
        : t("rehoming");
    return { value, tone: "warning", note: null };
  }
  if (state === "guard_blocked") {
    return {
      value: t("rehomeHeld"),
      tone: "warning",
      note: t("rehomeHeldNote"),
    };
  }
  return { value: null, tone: "warning", note: null };
}
