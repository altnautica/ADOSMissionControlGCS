"use client";

/**
 * @module command/nodes/RcElrsLinkTab
 * @description Node-detail tab for the CRSF / ExpressLRS control lane the
 * ados-crsf service transmits (the ground node is the transmitter; a drone can
 * host an agent-relay ELRS TX). Reads the per-node `crsf` snapshot from the
 * capability store and renders the lane state, link statistics, transmit power
 * / band, control mode, channel source, pilot-in-command authority, and relay
 * role. A multi-module node also gets one card per ELRS module.
 *
 * Honesty is the whole point of this surface (see the truthful-status-surface
 * discipline): a transmitting-but-unconfirmed lane reads `rf_unverified` as
 * itself, never "connected"; a MAVLink-over-ELRS lane whose command path is
 * gated shows that commands are NOT reaching the flight controller; an
 * unavailable PIC arbiter says so; and an unmeasured value reads as a dash, never
 * a fabricated zero. The tab reads the rendered node's own capability slice and
 * ages it: a node that stopped answering shows its last reading dimmed with
 * its age, never as current, and a node never heard from reads "not read"
 * rather than "not configured". A fresh reading with no lane renders an
 * explicit empty state.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { RadioTower, ShieldAlert, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CardPairs } from "./CardPairs";
import { Page } from "@/components/ui/page";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { reading } from "@/lib/reading";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";
import type {
  CrsfLinkState,
  CrsfState,
} from "@/lib/api/ground-station/types";
import { NodeEmptyState } from "./NodeEmptyState";
import { ElrsModulesCard } from "./ElrsModulesCard";

// Each coarse lane state with its label and tone. rf_unverified warns like
// degraded but reads as its own label (transmitting, reception unproven) and is
// never collapsed into connected.
const STATE_META: Record<CrsfLinkState, { key: string; tone: RadioDiagTone }> = {
  link_ok: { key: "linkOk", tone: "success" },
  ready: { key: "ready", tone: "muted" },
  unconfigured: { key: "unconfigured", tone: "muted" },
  degraded: { key: "degraded", tone: "warning" },
  rf_unverified: { key: "rfUnverified", tone: "warning" },
  disabled: { key: "disabled", tone: "muted" },
};

/** A good reading is neutral; `warn` and `crit` are the floors below it. */
function toneBelow(value: number | null, warn: number, crit: number): StatTone {
  if (value == null || value >= warn) return "default";
  return value >= crit ? "warning" : "error";
}

type T = ReturnType<typeof useTranslations>;

/** Control mode label. The known values are the lane's own wire tokens
 * (`crsf_rc` | `mavlink` | `airport`); any other value is shown verbatim
 * (honest, not fabricated); null reads as a dash. */
function modeLabel(mode: string | null, t: T): string | null {
  if (mode == null) return null;
  const n = mode.toLowerCase();
  if (n === "crsf_rc") return t("mode.crsfRc");
  if (n === "mavlink") return t("mode.mavlink");
  if (n === "airport") return t("mode.airport");
  return mode;
}

/** Channel-source label (handset HID / injection API / hybrid), verbatim
 * fallback for an unknown source, a dash when unreported. */
function channelSourceLabel(src: string | null, t: T): string | null {
  if (src == null) return null;
  const n = src.toLowerCase();
  if (n === "hid") return t("channelSource.hid");
  if (n === "inject") return t("channelSource.inject");
  if (n === "hybrid") return t("channelSource.hybrid");
  return src;
}

/** Relay-role label, verbatim for an unknown role. A lane that names no role
 * relays nothing. */
function relayRoleLabel(role: string | null, t: T): string {
  if (role == null) return t("relayRoleNone");
  const n = role.toLowerCase();
  if (n === "none") return t("relayRoleNone");
  if (n === "repeater") return t("relayRoleRepeater");
  if (n === "agent_last_mile") return t("relayRoleAgentLastMile");
  return role;
}

/** Pilot-in-command arbiter label. `unavailable` reads "Arbiter unavailable"
 * honestly; a named holder reads "Held by <holder>"; null (the heartbeat
 * projection drops pic) reads "Not reported", never a fabricated holder. */
function picLabel(pic: string | null, t: T): string {
  if (pic == null) return t("pic.notReported");
  const n = pic.toLowerCase();
  if (n === "unavailable") return t("pic.unavailable");
  if (n === "unclaimed" || n === "none") return t("pic.unclaimed");
  if (n === "claimed") return t("pic.claimed");
  return t("pic.heldBy", { holder: pic });
}

interface RcElrsLinkTabProps {
  /** The node whose lane this tab describes. */
  nodeDeviceId?: string | null;
  /** Test seam: render against an explicit current snapshot instead of the store. */
  crsf?: CrsfState | null;
}

export function RcElrsLinkTab({
  nodeDeviceId = null,
  crsf: crsfProp,
}: RcElrsLinkTabProps) {
  const t = useTranslations("rcElrsLink");
  const snapshot = useAgentCapabilitiesStore((s) =>
    selectDeviceCapabilities(s, nodeDeviceId),
  );
  // Re-derive the reading's age every second so a node that stops answering
  // turns stale on screen without waiting for another write.
  useClockTick();
  const seam = crsfProp !== undefined;
  const crsf = seam ? crsfProp : (snapshot?.crsf ?? null);
  const freshness = seam
    ? null
    : getFreshness(snapshot?.receivedAt ?? null);
  const stale =
    freshness !== null &&
    (freshness.state === "stale" || freshness.state === "offline");

  if (freshness?.state === "unknown") {
    return <NodeEmptyState icon={RadioTower} title={t("notRead.title")} body={t("notRead.body")} />;
  }
  if (!crsf) {
    // A last reading with no lane says nothing about the lane now if the node
    // has stopped answering.
    return stale ? (
      <NodeEmptyState icon={RadioTower}
        title={t("unreachable.title")}
        body={t("unreachable.body", { age: freshness.label })}
      />
    ) : (
      <NodeEmptyState icon={RadioTower} title={t("empty.title")} body={t("empty.body")} />
    );
  }

  const state = crsf.state;
  const meta = state ? STATE_META[state] : { key: "unknown", tone: "muted" as RadioDiagTone };

  // The transmit-proof verdict is its own tri-state field. Surface it as a
  // distinct chip only when the coarse state does not already say it, so the
  // "transmitting, reception unproven" fact is never lost even if the lane
  // reports another coarse state alongside an unverified verdict.
  const showUnverifiedChip =
    crsf.rfUnverified === true && state !== "rf_unverified";
  const commandGated = crsf.fcCommandDownGated === true;

  const mode = modeLabel(crsf.mode, t);
  return (
    <Page variant="wide">
      {stale && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          <AlertTriangle size={14} className="mt-px shrink-0" />
          <span>{t("staleBanner", { age: freshness.label })}</span>
        </p>
      )}
      <CardPairs>
        <Card
          className="@container"
          title={t("title")}
          icon={RadioTower}
          help={t("description")}
          state={stale ? "stale" : "ready"}
          bodyClassName="gap-3"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <LinkChip tone={meta.tone}>{t(`state.${meta.key}`)}</LinkChip>
            {showUnverifiedChip && <LinkChip tone="warning">{t("rfUnverifiedBadge")}</LinkChip>}
            {mode && <LinkChip>{mode}</LinkChip>}
            {crsf.relayRole && <LinkChip>{t("relayBadge", { role: relayRoleLabel(crsf.relayRole, t) })}</LinkChip>}
          </div>

          {/* Safety caveats are always visible text, never behind a help icon. */}
          {(state === "rf_unverified" || crsf.rfUnverified === true) && (
            <p className="flex items-start gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
              <ShieldAlert size={14} className="mt-px shrink-0" />
              <span>{t("rfUnverifiedCaveat")}</span>
            </p>
          )}

          {commandGated && (
            <div role="alert" className="rounded-md bg-status-warning/10 px-3 py-2 text-status-warning">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <AlertTriangle size={14} className="shrink-0" />
                {t("commandDownGated.title")}
              </div>
              <p className="mt-1 text-2xs leading-relaxed">{t("commandDownGated.body")}</p>
            </div>
          )}

          <div className="grid gap-x-6 @min-[480px]:grid-cols-2">
            <StatRow label={t("stats.rssi")} value={reading(crsf.rssiDbm, "dBm")} tone={toneBelow(crsf.rssiDbm, -60, -85)} />
            <StatRow label={t("stats.snr")} value={reading(crsf.snrDb, "dB")} />
            <StatRow label={t("stats.lqUplink")} value={reading(crsf.lqUplink, "%")} tone={toneBelow(crsf.lqUplink, 90, 70)} />
            <StatRow
              label={t("stats.lqDownlink")}
              value={reading(crsf.lqDownlink, "%")}
              tone={toneBelow(crsf.lqDownlink, 90, 70)}
            />
            <StatRow label={t("stats.band")} value={crsf.band} />
            <StatRow label={t("stats.packetRate")} value={reading(crsf.packetRateHz, "Hz")} />
            <StatRow label={t("stats.txPower")} value={reading(crsf.txPowerMw, "mW")} />
            <StatRow label={t("stats.txFrames")} value={reading(crsf.txFramesPerS, "/s")} />
            <StatRow label={t("stats.rxFrames")} value={reading(crsf.rxFramesPerS, "/s")} />
            <StatRow text label={t("stats.channelSource")} value={channelSourceLabel(crsf.channelSource, t)} />
            <StatRow text label={t("stats.pic")} value={picLabel(crsf.pic, t)} />
            <StatRow text label={t("stats.relayRole")} value={relayRoleLabel(crsf.relayRole, t)} />
          </div>

          {/* Transmit power and band are hardware-bounded, not region-gated,
              unless the operator pins a region. */}
          <p className="flex items-start gap-2 text-2xs text-text-tertiary">
            <ShieldAlert size={13} className="mt-px shrink-0" />
            <span>{t("rfComplianceNote")}</span>
          </p>
        </Card>
        {crsf.modules.length > 0 && <ElrsModulesCard modules={crsf.modules} stale={stale} />}
      </CardPairs>
    </Page>
  );
}
