"use client";

/**
 * @module command/settings/MacPinSection
 * @description An adapter without a hardware MAC takes a new address each
 * boot, which moves the node's IP; the agent pins a stable one. This page holds
 * the two switches and shows the verdict the node reports per adapter. An
 * absent report reads "not reported", never "nothing needs pinning". Pinning
 * one adapter by hand stays on the node (`ados network mac`).
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import type { MacStabilityAdapter } from "@/lib/agent/feature-types";
import { ConfigToggleField } from "./ConfigFields";

const STATE_CLASS: Record<string, string> = {
  stable: "text-text-secondary",
  pinned: "text-text-secondary",
  candidate: "text-status-warning",
  deferred: "text-status-warning",
  disabled: "text-text-secondary",
};

function AdapterCard({ adapter }: { adapter: MacStabilityAdapter }) {
  const t = useTranslations("nodeSettings.macPin");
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
      {state === "candidate" ? (
        <p className="mt-2 text-2xs text-status-warning">
          {t("candidateHint")}{" "}
          <code className="font-mono">
            ados network mac pin {adapter.name ?? "<iface>"}
          </code>
        </p>
      ) : null}
      {adapter.deferredReason ? (
        <p className="mt-2 text-2xs text-status-warning">
          {t("deferredReason", { reason: adapter.deferredReason })}
        </p>
      ) : null}
    </div>
  );
}

export function MacPinSection({ nodeDeviceId }: {
  /** Its adapter verdicts come from this node's own capability slice. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings.macPin");
  // The per-adapter verdicts ride the node's status feed (LAN full-status or
  // the cloud heartbeat), so the list works over either transport.
  const adapters = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.macStability?.adapters,
  );

  return (
    <CardPairs>
      <Card title={t("pinningTitle")}>
        <ConfigToggleField configKey="network.mac_pin.enabled" label={t("enabledLabel")} help={t("enabledHint")} />
        <ConfigToggleField
          configKey="network.mac_pin.apply_live_allowed"
          label={t("applyLiveLabel")}
          help={t("applyLiveHint")}
          confirm={(on) => on ? {
            title: t("applyLiveConfirmTitle"),
            message: t("applyLiveConfirmMessage"),
            confirmLabel: t("applyLiveConfirmAction"),
          } : null}
        />
      </Card>
      <Card
        title={t("adaptersTitle")}
        help={adapters?.some((a) => a.pinnedMac) ? t("dhcpHint") : undefined}
        state={adapters?.length ? "ready" : "empty"}
        emptyText={adapters ? t("noneTracked") : t("notReported")}
        bodyClassName="gap-2"
      >
        {adapters?.map((a, idx) => (
          <AdapterCard key={a.usbPath || a.name || a.vidpid || String(idx)} adapter={a} />
        ))}
      </Card>
    </CardPairs>
  );
}
