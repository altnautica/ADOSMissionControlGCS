"use client";

/**
 * @module command/settings/MacPinSection
 * @description An adapter without a hardware MAC takes a new address each
 * boot, which moves the node's IP; the agent pins a stable one. This page holds
 * the two switches and shows the verdict the node reports per adapter. An
 * absent report reads "not reported", never "nothing needs pinning". An
 * adapter can be pinned or unpinned by hand; the node applies it at its next
 * boot.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import type { MacStabilityAdapter } from "@/lib/agent/feature-types";
import { ConfigToggleField } from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { useNodeDirectAgent } from "./use-node-direct-agent";

const STATE_CLASS: Record<string, string> = {
  stable: "text-text-secondary",
  pinned: "text-text-secondary",
  candidate: "text-status-warning",
  deferred: "text-status-warning",
  disabled: "text-text-secondary",
};

/** Pins or unpins (null) one adapter by its interface name; null without a
 * direct connection to the node. */
type SetPin = ((iface: string, mac: string | null) => Promise<boolean>) | null;

function AdapterCard({ adapter, setPin }: { adapter: MacStabilityAdapter; setPin: SetPin }) {
  const t = useTranslations("nodeSettings.macPin");
  const [busy, setBusy] = useState(false);
  const state = adapter.state ?? "stable";

  // Known states map to translated labels; a forward-versioned state string
  // renders raw rather than being mislabeled.
  const stateLabel = (() => {
    switch (state) {
      case "stable":
        return t("stateStable");
      case "pinned":
        return t("statePinned");
      case "candidate":
        return t("stateCandidate");
      case "deferred":
        return t("stateDeferred");
      case "disabled":
        return t("stateDisabled");
      default:
        return state;
    }
  })();

  const sourceLabel = (() => {
    switch (adapter.source) {
      case "quirk":
        return t("sourceQuirk");
      case "learned":
        return t("sourceLearned");
      case "override":
        return t("sourceOverride");
      default:
        return adapter.source ?? null;
    }
  })();

  const title = adapter.name || adapter.vidpid || t("adapterFallbackName");
  const iface = adapter.name;
  const mac = adapter.lastSeenMac ?? null;
  // An address the hardware holds needs no pin; without an interface name or an
  // address there is nothing to ask the node for.
  const pinnable = !!iface && (!!adapter.pinnedMac || (state !== "stable" && mac !== null));
  const change = async () => {
    if (!iface || !setPin) return;
    setBusy(true);
    await setPin(iface, adapter.pinnedMac ? null : mac);
    setBusy(false);
  };

  return (
    <div className="rounded-md bg-bg-tertiary/50 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="font-mono text-sm text-text-primary">{title}</span>
        <span
          className={`shrink-0 text-xs font-medium ${
            STATE_CLASS[state] ?? "text-text-secondary"
          }`}
        >
          {stateLabel}
        </span>
      </div>
      <div>
        {adapter.vidpid ? (
          <StatRow label={t("chipsetLabel")} value={adapter.vidpid} />
        ) : null}
        {adapter.pinnedMac ? (
          <StatRow
            label={t("pinnedMacLabel")}
            value={adapter.pinnedMac}
          />
        ) : null}
        {adapter.lastSeenMac && adapter.lastSeenMac !== adapter.pinnedMac ? (
          <StatRow label={t("currentMacLabel")} value={adapter.lastSeenMac} />
        ) : null}
        {sourceLabel ? (
          <StatRow label={t("sourceLabel")} value={sourceLabel} />
        ) : null}
      </div>
      {state === "candidate" && <p className="mt-2 text-2xs text-status-warning">{t("candidateHint")}</p>}
      {adapter.deferredReason ? (
        <p className="mt-2 text-2xs text-status-warning">
          {t("deferredReason", { reason: adapter.deferredReason })}
        </p>
      ) : null}
      {pinnable && (
        <div className="mt-2 flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            loading={busy}
            disabled={setPin === null}
            title={setPin === null ? t("pinRequiresLan") : undefined}
            onClick={() => void change()}
          >
            {t(adapter.pinnedMac ? "unpin" : "pin")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function MacPinSection({ nodeDeviceId }: {
  /** Its adapter verdicts come from this node's own capability slice. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings.macPin");
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const { apply, withArmedOverride } = useSettingsForm();
  const setPin: SetPin = client && ((iface, mac) =>
    apply(async () => {
      await withArmedOverride((force): Promise<unknown> =>
        mac === null ? client.unpinMac(iface, { force }) : client.pinMac(iface, mac, { force }),
      );
    }));
  // The per-adapter verdicts ride the node's status feed (LAN full-status or
  // the cloud heartbeat), so the list works over either transport.
  const adapters = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.macStability?.adapters,
  );

  return (
    <CardPairs>
      <Card title={t("pinningTitle")}>
        <ConfigToggleField configKey="network.mac_pin.enabled" label={t("enabledLabel")} help={t("enabledHint")} />
        <ConfigToggleField configKey="network.mac_pin.apply_live_allowed" label={t("applyLiveLabel")} help={t("applyLiveHint")} />
      </Card>
      <Card
        title={t("adaptersTitle")}
        help={adapters?.some((a) => a.pinnedMac) ? t("dhcpHint") : undefined}
        state={adapters?.length ? "ready" : "empty"}
        emptyText={adapters ? t("noneTracked") : t("notReported")}
        bodyClassName="gap-2"
      >
        {adapters?.map((a, idx) => (
          <AdapterCard key={a.usbPath || a.name || a.vidpid || String(idx)} adapter={a} setPin={setPin} />
        ))}
      </Card>
    </CardPairs>
  );
}
