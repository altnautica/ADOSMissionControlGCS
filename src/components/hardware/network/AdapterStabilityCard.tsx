"use client";

/**
 * @module AdapterStabilityCard
 * @description Per-adapter stable-MAC pin verdicts. An onboard adapter with
 * no efuse MAC randomizes its address each boot, which churns the DHCP lease
 * and the box's IP; the agent pins a stable MAC so the IP stops moving. The
 * card shows what was handled and the pinned MAC to reserve. Read-only: pin and
 * unpin are the node's Network settings and `ados network mac`.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { MacStabilityAdapter } from "@/lib/agent/feature-types";
import { Card } from "@/components/ui/card";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

/** Pin states with a `hardware.adapterStabilityCard.state.*` label. */
const STATE_TONE: Record<string, StatTone> = {
  stable: "default",
  pinned: "default",
  candidate: "warning",
  deferred: "warning",
  disabled: "muted",
};

const NO_ADAPTERS: readonly MacStabilityAdapter[] = [];

/** The adapters worth a card: none on a board whose adapters all keep their
 * own address. */
export function useUnstableAdapters(nodeDeviceId: string | null): readonly MacStabilityAdapter[] {
  const adapters = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId)?.macStability)?.adapters ?? NO_ADAPTERS;
  return adapters.some((a) => a.state && a.state !== "stable") ? adapters : NO_ADAPTERS;
}

export function AdapterStabilityCard({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("hardware.adapterStabilityCard");
  const adapters = useUnstableAdapters(nodeDeviceId);
  if (adapters.length === 0) return null;
  return (
    <Card className="@container" title={t("adapterStability")} help={t("help")} bodyClassName="gap-3">
      {adapters.map((a, idx) => {
        const state = a.state ?? "stable";
        return (
          <div key={a.usbPath || a.name || a.vidpid || idx} className="rounded-md bg-bg-tertiary/50 px-2.5 py-2">
            <StatRow
              text
              label={<span className="font-mono text-text-primary">{a.name || a.vidpid || t("adapter")}</span>}
              value={state in STATE_TONE ? t(`state.${state}`) : state}
              tone={STATE_TONE[state] ?? "default"}
            />
            <div className="grid gap-x-6 @min-[480px]:grid-cols-2">
              {a.vidpid && <StatRow label={t("chipset")} value={a.vidpid} />}
              {a.pinnedMac && <StatRow label={t("pinnedMAC")} value={a.pinnedMac} />}
              {a.lastSeenMac && a.lastSeenMac !== a.pinnedMac && (
                <StatRow label={t("currentMAC")} value={a.lastSeenMac} />
              )}
              {a.source && <StatRow text label={t("detectedBy")} value={t.has(`source.${a.source}`) ? t(`source.${a.source}`) : a.source} />}
            </div>
            {state === "candidate" && (
              <p className="mt-1 text-2xs text-status-warning">
                {t("candidateHint")}{" "}
                <code className="font-mono">ados network mac pin {a.name ?? "<iface>"}</code>
              </p>
            )}
            {a.deferredReason && (
              <p className="mt-1 text-2xs text-status-warning">{t("deferred", { reason: a.deferredReason })}</p>
            )}
          </div>
        );
      })}
    </Card>
  );
}
