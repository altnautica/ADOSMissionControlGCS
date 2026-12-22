"use client";

/**
 * @module command/settings/SecuritySection
 * @description Who can reach the node and what they need to do it. Where the
 * control front answers: always the network on a dedicated box, and on a
 * personal computer only when it is shared. The two connection checks are
 * confirmed when turned off. The pairing key shows only as set or not set
 * (re-pairing issues a new one), and the dashboard PIN is set on the Health
 * tab.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { resolveConfigProxyTarget } from "@/lib/agent/config-access";
import {
  getDashboardPinStatus,
  type DashboardPinStatus,
} from "@/lib/agent/local-pair-client";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { ConfigTextField, ConfigToggleField, ReadoutRow } from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";
import type { HostKind } from "./use-node-host";
import { webAddressProblem } from "./web-address";

/** Map the redacted API-key config field to a state label key. The value is
 * NEVER rendered: any non-empty string (the agent serves the redaction
 * sentinel for a set key) reads "set", an empty string reads "not set", and
 * an absent field reads "not reported". */
export function apiKeyStateKey(
  config: Record<string, unknown> | null,
): "set" | "notSet" | "notReported" {
  const raw = readConfigPath(config, "security.api.api_key");
  if (typeof raw !== "string") return "notReported";
  return raw.length > 0 ? "set" : "notSet";
}

/** One completed PIN-posture read, tagged with the host it answered for so a
 * re-resolved target renders "checking" instead of the stale posture. */
interface PinRead {
  target: string;
  status: DashboardPinStatus | null;
  failed: boolean;
}

export function SecuritySection({ nodeDeviceId, hostKind }: {
  /** The node this page is rendered for. The PIN read resolves its LAN target
   * from this id, never from the focused-node connection. */
  nodeDeviceId: string | null;
  /** Null until the node has said what it runs on. */
  hostKind: HostKind | null;
}) {
  const t = useTranslations("nodeSettings.security");
  const tNode = useTranslations("nodeSettings");
  const { config } = useSettingsForm();
  // Subscribed so a pair/unpair mid-session re-resolves the PIN target.
  const localNodes = useLocalNodesStore((s) => s.nodes);

  // Keyed on the target's strings: the pairing arrays are replaced on every
  // presence stamp and cloud-sync update, and keying on them re-read the PIN
  // posture each time.
  const pinTarget = resolveConfigProxyTarget(nodeDeviceId, { localNodes });
  const pinHost = pinTarget?.host ?? null;
  const pinApiKey = pinTarget?.apiKey ?? "";

  const [pinRead, setPinRead] = useState<PinRead | null>(null);

  useEffect(() => {
    if (pinHost === null) return;
    let cancelled = false;
    getDashboardPinStatus(pinHost, pinApiKey)
      .then((status) => {
        if (!cancelled) setPinRead({ target: pinHost, status, failed: false });
      })
      .catch(() => {
        if (!cancelled)
          setPinRead({ target: pinHost, status: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [pinHost, pinApiKey]);

  // The pairing key's state only; the value never renders.
  const keyState = apiKeyStateKey(config);
  const keyValue =
    keyState === "set" ? t("apiKeySet") : keyState === "notSet" ? t("apiKeyNotSet") : null;

  // The PIN's posture; the Health tab's card owns the writes.
  const pinValue = ((): { text: string; tone?: "warning" } | null => {
    if (pinHost === null) return null;
    if (pinRead === null || pinRead.target !== pinHost)
      return { text: t("pinChecking") };
    if (pinRead.failed || pinRead.status === null)
      return { text: t("pinReadFailed") };
    if (pinRead.status.locked)
      return { text: t("pinLocked"), tone: "warning" };
    return pinRead.status.pinSet
      ? { text: t("pinSet") }
      : { text: t("pinNotSet") };
  })();

  return (
    <CardPairs>
      <Card title={t("accessTitle")}>
        {hostKind === "personal" ? (
          <ConfigToggleField
            configKey="host.share_on_lan"
            label={t("shareLabel")}
            help={t("shareHint")}
            confirm={(on) => on ? null : {
              title: t("shareOffConfirmTitle"),
              message: t("shareOffConfirmMessage"),
              confirmLabel: t("shareOffConfirmAction"),
            }}
          />
        ) : (
          <ReadoutRow
            text
            label={t("reachLabel")}
            help={t("reachHint")}
            value={hostKind === "appliance" ? t("reachNetwork") : null}
          />
        )}
        <ConfigToggleField
          configKey="mavlink.ws_proxy_enforce_auth"
          label={t("wsEnforceLabel")}
          help={t("wsEnforceHint")}
          confirm={(on) => on ? null : {
            title: t("wsEnforceConfirmTitle"),
            message: t("wsEnforceConfirmMessage"),
            confirmLabel: t("wsEnforceConfirmAction"),
          }}
        />
        <ConfigToggleField
          configKey="security.setup_token_required"
          label={t("setupTokenLabel")}
          help={t("setupTokenHint")}
          confirm={(on) => on ? null : {
            title: t("setupTokenConfirmTitle"),
            message: t("setupTokenConfirmMessage"),
            confirmLabel: t("setupTokenConfirmAction"),
          }}
        />
      </Card>
      <Card title={t("keysTitle")}>
        <ReadoutRow text label={t("apiKeyLabel")} help={t("apiKeyHint")} value={keyValue} />
        <ReadoutRow
          text
          label={t("pinLabel")}
          help={pinValue ? t("pinHint") : t("pinNoPath")}
          value={pinValue?.text ?? null}
          tone={pinValue?.tone}
        />
        <ConfigTextField
          stacked
          configKey="api.mission_control_url"
          label={t("missionControlUrlLabel")}
          help={t("missionControlUrlHint")}
          placeholder="https://gcs.example.com"
          validate={(url) => (webAddressProblem(url) ? tNode("webAddressInvalid") : null)}
        />
      </Card>
    </CardPairs>
  );
}
