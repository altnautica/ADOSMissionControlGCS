"use client";

/**
 * @module command/system/RegulatoryRegionPanel
 * @description Writable operating-region control for one node's radio.
 * A fresh agent ships UNRESTRICTED: it brings the radio up and
 * transmits on the configured channel without a verified regulatory
 * domain. The operator opts into a region (an ISO 3166-1 alpha-2 country
 * code) to re-enable the strict regulatory gate and the region's legal
 * power limit. The control writes only what the operator picks; it never
 * auto-pins a code on the operator's behalf. The agent owns the default.
 *
 * The live posture is read back from the heartbeat (`regPosture` /
 * `pinnedRegion` / `regVerified`, falling back to `regDomain`) so the
 * operator sees the effective state confirm the round-trip. Writes ride
 * the shared config-access resolution FOR THE NODE THIS PANEL IS RENDERED
 * FOR — its device id and (for a WFB-relayed drone) its relay reach arrive
 * as props, never from the focused-node connection store: that store lags
 * the render, so an ambient resolution can pin a region on the previously
 * connected aircraft. The direct client carries the write only when it is
 * attached to this node; otherwise the server-side config proxy against
 * this node's stored LAN pairing does, so a cloud session stays writable,
 * and a relayed drone writes over its ground station's relay-proxy. The
 * control degrades to read-only only when no path reaches the node.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  capabilityPresence,
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import {
  directClientForNode,
  resolveConfigAccess,
  applySetupViaAccess,
} from "@/lib/agent/config-access";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import { isDemoMode } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { useSuggestedRegion } from "@/hooks/use-suggested-region";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import {
  COMMON_REGIONS,
  OTHER_REGION_VALUE,
  UNRESTRICTED_VALUE,
  isCommonRegion,
  normalizeRegionCode,
  regionName,
  regionPickerValue,
} from "@/lib/operating-region";
import { UnrestrictedRegionBadge } from "./UnrestrictedRegionBadge";

export interface RegulatoryRegionPanelProps {
  /** The node this panel is rendered for: its agent device id (direct reach),
   * or a WFB-relayed drone's own peer id. Null when the GCS has no identity
   * for it, which resolves read-only rather than writing somewhere else. */
  nodeDeviceId: string | null;
  /** The relaying ground station's reach, for a drone with no address of its
   * own. Null for a directly-paired node. */
  relayReach?: RelayReach | null;
}

/** False only when this node is known to have no radio surface (a compute node,
 * or a drone with no air-side adapter). A node whose capabilities were never
 * heard keeps the card and reads as an unknown posture. */
export function useMayHaveRadio(nodeDeviceId: string | null): boolean {
  return useAgentCapabilitiesStore(
    (s) =>
      capabilityPresence(
        selectDeviceCapabilities(s, nodeDeviceId),
        (c) => c.radio !== null || c.radioStackState !== undefined,
      ) !== "absent",
  );
}

export function RegulatoryRegionPanel({
  nodeDeviceId,
  relayReach = null,
}: RegulatoryRegionPanelProps) {
  // This node's own capability slice, never the focused one: the focused slice
  // paints the previously shown node during a switch and is cleared when its
  // connection drops, while this node may still be writable over the proxy.
  const mayHaveRadio = useMayHaveRadio(nodeDeviceId);
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const storeClient = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const setNodeRegion = useLocalNodesStore((s) => s.setNodeRegion);
  const nodes = useLocalNodesStore((s) => s.nodes);
  const t = useTranslations("operatingRegion");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  // An operator-pending pick: the unrestricted sentinel, a common region code,
  // or the "other" sentinel that reveals the free-text ISO field. Null follows
  // the node's live posture. Once applied, it is held until the heartbeat
  // reflects it, then dropped so the picker follows the live posture again.
  const [pending, setPending] = useState<{
    selection: string;
    otherCode: string;
    applied: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  // Only fills the picker; the operator's Apply is what writes it.
  const suggested = useSuggestedRegion(nodeDeviceId);

  const radio = caps?.radio ?? null;

  // Effective posture from the heartbeat. Prefer the explicit regPosture /
  // pinnedRegion fields; fall back to the legacy regDomain so an older
  // agent that only reports regDomain still renders the right badge (a set
  // regDomain implies a pinned region, absence implies unrestricted). Null
  // when this node has not reported a radio yet.
  const pinnedRegion =
    radio?.pinnedRegion ?? (radio?.regDomain ? radio.regDomain : null);
  const livePosture: "unrestricted" | "region" | null =
    radio === null
      ? null
      : radio.regPosture === "region" || (radio.regPosture == null && pinnedRegion)
        ? "region"
        : "unrestricted";
  const regVerified = radio?.regVerified ?? null;

  // The picker value the live posture corresponds to.
  const live: { selection: string; otherCode: string } | null =
    livePosture === null
      ? null
      : livePosture === "unrestricted" || !pinnedRegion
        ? { selection: UNRESTRICTED_VALUE, otherCode: "" }
        : isCommonRegion(pinnedRegion.toUpperCase())
          ? { selection: pinnedRegion.toUpperCase(), otherCode: "" }
          : { selection: OTHER_REGION_VALUE, otherCode: pinnedRegion.toUpperCase() };

  if (
    pending?.applied &&
    live &&
    live.selection === pending.selection &&
    (pending.selection !== OTHER_REGION_VALUE ||
      normalizeRegionCode(pending.otherCode) === live.otherCode)
  ) {
    setPending(null);
  }

  if (!mayHaveRadio) return null;

  const start = suggested ? regionPickerValue(suggested) : live;
  const dirty = pending ? !pending.applied : suggested !== null;
  const selection = pending?.selection ?? start?.selection ?? "";
  const otherCode = pending?.otherCode ?? start?.otherCode ?? "";

  // The node's own LAN record, so the chosen region is remembered across a
  // re-pair / re-flash of that same node. Keyed strictly by the rendered
  // node's device id — an `agentUrl` fallback would match whichever node the
  // connection store currently holds, i.e. the wrong one.
  const activeNode =
    nodes.find((n) => nodeDeviceId !== null && n.deviceId === nodeDeviceId) ??
    null;

  // Shared writable-path resolution for THIS node: its direct client when the
  // attached one serves it, else the server-side config proxy against its
  // stored LAN pairing, else its ground station's relay-proxy, and read-only
  // only when no path reaches it at all.
  //
  // DEMO-MODE BRANCH (gated on isDemoMode, real fleets unaffected): the demo
  // attaches one mock client and never sets a focused device id, so the
  // identity gate would drop the write to the proxy lane and send it to a
  // demo pairing record's LAN address.
  const access = resolveConfigAccess(
    isDemoMode()
      ? storeClient
      : directClientForNode(storeClient, attachedDeviceId, nodeDeviceId),
    nodeDeviceId,
    relayReach,
    { localNodes: nodes },
  );
  const readOnly = access.mode === "none";

  const options: SelectOption[] = [
    {
      value: UNRESTRICTED_VALUE,
      label: t("optionUnrestricted"),
      description: t("optionUnrestrictedHint"),
    },
    ...COMMON_REGIONS.map((r) => ({
      value: r.code,
      label: `${r.name} (${r.code})`,
    })),
    {
      value: OTHER_REGION_VALUE,
      label: t("optionOther"),
      description: t("optionOtherHint"),
    },
  ];

  // The mode + region the picker currently resolves to, and whether it is
  // a valid choice to apply.
  const resolvedMode: "unrestricted" | "region" =
    selection === UNRESTRICTED_VALUE ? "unrestricted" : "region";
  const resolvedRegion: string | null =
    selection === UNRESTRICTED_VALUE
      ? null
      : selection === OTHER_REGION_VALUE
        ? normalizeRegionCode(otherCode)
        : selection;
  const otherInvalid =
    selection === OTHER_REGION_VALUE && otherCode.trim().length > 0 && resolvedRegion === null;
  const canApply =
    !readOnly &&
    !saving &&
    dirty &&
    (resolvedMode === "unrestricted" || resolvedRegion !== null);

  const onSelectionChange = (next: string) => {
    setPending({ selection: next, otherCode, applied: false });
  };

  const onApply = async () => {
    if (readOnly || saving) return;
    if (resolvedMode === "region" && resolvedRegion === null) return;
    setSaving(true);
    try {
      // One setup apply carries mode and region together, so the node never
      // holds a mixed posture and records the operator acknowledgement. It
      // rides whichever transport resolved for this node. An armed vehicle
      // refuses it, and the operator is asked before it is sent again.
      const update = {
        regulatory:
          resolvedMode === "region"
            ? { mode: "region", region: resolvedRegion }
            : { mode: "unrestricted" },
      };
      const result = await withArmedOverride((force) =>
        applySetupViaAccess(access, force ? { ...update, force } : update),
      );
      if (!result.overall) {
        throw new AgentWriteRefusal(result.sections?.regulatory?.message || t("applyFailed"));
      }
      // Remember the choice against this node so a re-pair / re-flash can
      // re-apply it. Keyed by the agent's stable device id.
      if (activeNode) {
        setNodeRegion(
          activeNode.deviceId,
          resolvedMode === "region" ? resolvedRegion : null,
        );
      }
      toast(t("applied"), "success");
      setPending({ selection, otherCode, applied: true });
    } catch (err) {
      toast(describeAgentError(err, t("applyFailed")), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      className="@container"
      title={t("title")}
      icon={Globe}
      trailing={
        livePosture === null ? (
          <LinkChip>{t("postureUnknown")}</LinkChip>
        ) : livePosture === "unrestricted" ? (
          <UnrestrictedRegionBadge />
        ) : (
          <LinkChip tone="success">{t("regionEnforced", { region: regionName(pinnedRegion ?? "") })}</LinkChip>
        )
      }
      bodyClassName="gap-3"
    >
      <StatRow
        text
        label={t("livePosture")}
        value={
          livePosture === null
            ? t("liveUnknown")
            : livePosture === "unrestricted"
              ? t("liveUnrestricted")
              : t("livePinned", { region: regionName(pinnedRegion ?? "") })
        }
      />
      {livePosture === "region" && regVerified === false && (
        <p className="text-xs text-status-warning">{t("regionUnverified")}</p>
      )}

      {/* Region picker. */}
      <div className="flex flex-col gap-3 @min-[420px]:flex-row @min-[420px]:items-end">
        <div className="min-w-[220px] flex-1">
          <Select
            label={t("pickerLabel")}
            options={options}
            value={selection}
            onChange={onSelectionChange}
            disabled={readOnly}
            searchable
          />
        </div>
        {selection === OTHER_REGION_VALUE ? (
          <div className="min-w-[140px]">
            <label className="mb-1 block text-xs text-text-secondary">
              {t("otherFieldLabel")}
            </label>
            <input
              type="text"
              value={otherCode}
              maxLength={2}
              placeholder={t("otherFieldPlaceholder")}
              onChange={(e) => {
                setPending({ selection, otherCode: e.target.value, applied: false });
              }}
              disabled={readOnly}
              className="h-8 w-full rounded-md border border-border-default bg-bg-tertiary px-2 font-mono text-ui text-text-primary focus:border-accent-primary focus:outline-none focus-ring disabled:opacity-50"
            />
          </div>
        ) : null}
        <Button
          variant="primary"
          onClick={() => void onApply()}
          disabled={!canApply}
        >
          {saving ? t("applying") : t("applyButton")}
        </Button>
      </div>

      {otherInvalid ? (
        <p className="text-2xs text-status-error">{t("otherInvalid")}</p>
      ) : null}

      {suggested && !pending && (
        <p className="text-2xs text-text-secondary">{t("suggestedNote", { region: regionName(suggested) })}</p>
      )}
      <p className="text-2xs text-text-tertiary">
        {resolvedMode === "unrestricted" ? t("applyHintUnrestricted") : t("applyHintRegion")}
      </p>
      {readOnly ? (
        <p className="text-2xs text-text-tertiary">
          {t("readOnlyNoAgent")}
        </p>
      ) : null}
      {armedOverrideDialog}
    </Card>
  );
}
