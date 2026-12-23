/**
 * @module hardware/radio/labels
 * @description Locale-aware label resolvers for the radio sub-panels.
 * Kept separate from the React components so they can be unit-tested
 * without spinning up the i18n provider.
 * @license GPL-3.0-only
 */

import type { useTranslations } from "next-intl";
import type { StatTone } from "@/components/ui/stat";
import type {
  RadioLinkState,
  RadioTopology,
  RadioPeerLink,
  RadioHopState,
  RadioHopKeyStatus,
  RadioAcquireState,
  RadioLinkDiag,
} from "@/lib/api/ground-station/types";

export function linkStateLabel(
  t: ReturnType<typeof useTranslations>,
  state: RadioLinkState,
): string {
  const map: Record<RadioLinkState, string> = {
    absent: "linkState.absent",
    disconnected: "linkState.disconnected",
    unpaired: "linkState.unpaired",
    auto_pairing: "linkState.auto_pairing",
    binding: "linkState.binding",
    connecting: "linkState.connecting",
    connected: "linkState.connected",
    degraded: "linkState.degraded",
    rf_unverified: "linkState.rf_unverified",
  };
  // The normalizer clamps an unknown state, but the cloud-relay radio block is
  // read un-normalized, so an out-of-contract string can reach here at runtime.
  // Render it verbatim rather than translating an undefined key.
  const key = map[state];
  return key ? t(key) : String(state);
}

// Semantic tone for the coarse link state, in the same vocabulary as the
// link-diagnosis tone. A transmitting-but-unproven link is a warning: it is
// not healthy, and it is not silent either — treating it as an error would
// claim the radio is dead, treating it as success would claim it is working.
export function linkStateTone(state: RadioLinkState): RadioDiagTone {
  switch (state) {
    case "connected":
      return "success";
    case "rf_unverified":
    case "degraded":
    case "connecting":
    case "binding":
    case "auto_pairing":
      return "warning";
    case "disconnected":
      return "error";
    case "absent":
    case "unpaired":
      return "muted";
    // An out-of-contract state over the un-normalized cloud-relay path reads
    // as neutral rather than falling through to undefined.
    default:
      return "muted";
  }
}

// Whether a link is carrying anything, for the surfaces that summarise a node
// in one badge. Three answers, not two: "unproven" is a link whose transmitter
// is running while nothing has confirmed reception. Collapsing it into "down"
// reports a live transmitter as silent; collapsing it into "up" reports an
// unproven path as working. Both are claims the reading exists to refuse.
export type RadioLinkReach = "up" | "unproven" | "down";

export function linkStateReach(state: RadioLinkState): RadioLinkReach {
  switch (state) {
    case "connected":
    case "degraded":
      return "up";
    case "rf_unverified":
      return "unproven";
    default:
      return "down";
  }
}

export function topologyLabel(
  t: ReturnType<typeof useTranslations>,
  topology: RadioTopology,
): string {
  if (topology === "host_vbus") return t("topology.hostVbus");
  if (topology === "powered_hub") return t("topology.poweredHub");
  return t("topology.external5v");
}

export function peerLinkLabel(
  t: ReturnType<typeof useTranslations>,
  peerLink: RadioPeerLink,
): string {
  const map: Record<RadioPeerLink, string> = {
    linked: "peerLinkState.linked",
    searching: "peerLinkState.searching",
    no_peer: "peerLinkState.no_peer",
  };
  return t(map[peerLink]);
}

// Linked is healthy, still searching is a warning (the radio is up but the peer
// has not been heard yet), and no peer is an error.
export const PEER_LINK_TONE: Record<RadioPeerLink, RadioDiagTone> = {
  linked: "success",
  searching: "warning",
  no_peer: "error",
};

// Hopping is a normal transient state, so only searching warns.
export const HOP_STATE_TONE: Record<RadioHopState, RadioDiagTone> = {
  idle: "muted",
  searching: "warning",
  locked: "success",
  hopping: "muted",
};

export const ACQUIRE_STATE_TONE: Record<RadioAcquireState, RadioDiagTone> = {
  idle: "muted",
  searching: "warning",
  locked: "success",
  "no-peer": "error",
};

export function hopStateLabel(
  t: ReturnType<typeof useTranslations>,
  hopState: RadioHopState,
): string {
  const map: Record<RadioHopState, string> = {
    idle: "hopState.idle",
    searching: "hopState.searching",
    locked: "hopState.locked",
    hopping: "hopState.hopping",
  };
  return t(map[hopState]);
}

// Operator copy for the ground station's control-plane key state. Keys live
// under the `hardware.radio` namespace.
export function hopKeyStatusLabel(
  t: ReturnType<typeof useTranslations>,
  status: RadioHopKeyStatus,
): string {
  const map: Record<RadioHopKeyStatus, string> = {
    bound: "hopKeyStatus.bound",
    cold_start: "hopKeyStatus.cold_start",
    key_unavailable: "hopKeyStatus.key_unavailable",
  };
  return t(map[status]);
}

// A bound key is neutral, not healthy: it only says this station's own key
// reads, and a mis-keyed pair still reads bound. Cold start and an unreadable
// key both mean the link is not authenticated under its pair key, so both
// warn: a ground that stays in cold start after pairing never got the key.
export function hopKeyStatusTone(status: RadioHopKeyStatus): RadioDiagTone {
  return status === "bound" ? "muted" : "warning";
}

export function acquireStateLabel(
  t: ReturnType<typeof useTranslations>,
  acquireState: RadioAcquireState,
): string {
  const map: Record<RadioAcquireState, string> = {
    idle: "acquireState.idle",
    searching: "acquireState.searching",
    locked: "acquireState.locked",
    "no-peer": "acquireState.no_peer",
  };
  return t(map[acquireState]);
}

// Coarse radio-stack health rollup the agent reports on its heartbeat:
// "ok" or the reason the stack is not transmitting.
export type RadioStackState =
  | "ok"
  | "no_injection"
  | "unpaired"
  | "no_bind_artifacts"
  | "stack_incomplete";

export function radioStackStateLabel(
  t: ReturnType<typeof useTranslations>,
  state: RadioStackState,
): string {
  const map: Record<RadioStackState, string> = {
    ok: "radioStackState.ok",
    no_injection: "radioStackState.no_injection",
    unpaired: "radioStackState.unpaired",
    no_bind_artifacts: "radioStackState.no_bind_artifacts",
    stack_incomplete: "radioStackState.stack_incomplete",
  };
  return t(map[state]);
}

export function linkDiagLabel(
  t: ReturnType<typeof useTranslations>,
  diag: RadioLinkDiag,
): string {
  const map: Record<RadioLinkDiag, string> = {
    deaf: "linkDiag.deaf",
    mis_keyed: "linkDiag.mis_keyed",
    jammed: "linkDiag.jammed",
    healthy: "linkDiag.healthy",
    searching: "linkDiag.searching",
  };
  // The normalizer clamps unknown verdicts to null, but the cloud-relay radio
  // path is read un-normalized, so an out-of-contract string can reach here at
  // runtime. Render it verbatim rather than translating an undefined key.
  const key = map[diag];
  return key ? t(key) : String(diag);
}

// Semantic tone for the link-diagnosis verdict, matching the status color
// vocabulary: healthy is good, jammed warns, deaf / mis_keyed are errors,
// searching is a neutral in-progress state.
export type RadioDiagTone = "success" | "warning" | "error" | "muted";

export function linkDiagTone(diag: RadioLinkDiag): RadioDiagTone {
  switch (diag) {
    case "healthy":
      return "success";
    case "jammed":
      return "warning";
    case "deaf":
    case "mis_keyed":
      return "error";
    case "searching":
      return "muted";
    // An out-of-contract verdict over the un-normalized cloud-relay path reads
    // as a neutral/muted tone rather than falling through to undefined.
    default:
      return "muted";
  }
}

/** The reading tone for a verdict: a healthy one is neutral, so only a fault
 * takes a colour, and one nobody reported is muted, so it never reads as
 * healthy. */
export function diagStatTone(tone: RadioDiagTone): StatTone {
  return tone === "success" ? "default" : tone;
}

// Friendly band label. The agent emits the U-NII band slug; render a
// human label, falling back to the raw value for any future band.
export function bandLabel(
  t: ReturnType<typeof useTranslations>,
  band: string,
): string {
  if (band === "u-nii-1") return t("bandState.unii1");
  if (band === "u-nii-3") return t("bandState.unii3");
  if (band === "all") return t("bandState.all");
  return band;
}

/** What the agent could not do with a tuning write, in plain words: the write
 * route answers 200 and names each miss by code. */
export function tuningWarning(t: ReturnType<typeof useTranslations>, warnings: readonly string[]): string {
  if (warnings.includes("radio_unavailable")) return t("tuning.warnRadioUnavailable");
  if (warnings.includes("persist_failed")) return t("tuning.warnNotSaved");
  return t("tuning.warnRefused", { codes: warnings.join(", ") });
}

/** A channel with its frequency when known; null when no channel was reported. */
export function channelText(channel: number | null, freqMhz: number | null): string | null {
  if (channel == null) return null;
  return freqMhz == null ? `CH ${channel}` : `CH ${channel} (${freqMhz.toFixed(0)} MHz)`;
}
