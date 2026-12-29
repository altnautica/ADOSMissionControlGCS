"use client";

/**
 * @module node-detail/NodeHeaderChips
 * @description The node-detail header's live chips, each its own component so
 * the fast-changing input it reads re-renders only the chip, not the whole
 * panel and its active surface. A normal state is quiet: a neutral chip with a
 * small dot. Colour marks only what needs the operator.
 * @license GPL-3.0-only
 */

import Link from "next/link";
import { useTranslations } from "next-intl";
import { BatteryMedium, PlugZap, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { StatusDot } from "@/components/ui/status-dot";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import { useShellModalsAllowed } from "@/hooks/use-shell-modals-allowed";
import { knownRemainingPct } from "@/lib/battery";
import { useBatteryBand } from "@/lib/battery-bands";
import { specString } from "@/lib/cockpit/spec-strings";
import { AIRCRAFT_SETUP_HREF } from "@/lib/fc-setup/aircraft-setup-href";
import { useAgentFcSetup } from "@/lib/fc-setup/use-fc-setup";
import { showsFcSurfaces } from "@/lib/nodes/node-profile";
import { useReachedViaName } from "@/lib/nodes/reach-provenance";
import type { StatusLevel } from "@/lib/status-level";
import { isFresh } from "@/lib/telemetry/freshness";
import { cn } from "@/lib/utils";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { useClockStore } from "@/stores/clock-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useNodeBrand, type EffProfile } from "./node-brand";
import { useNodeConnect } from "./use-node-connect";

const CHIP = "flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-2xs font-medium";

function StateChip({ level, title, children, testId }: {
  level: StatusLevel;
  title?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <span className={cn(CHIP, "bg-bg-tertiary/60 text-text-secondary")} title={title} data-testid={testId}>
      <StatusDot status={level} size="xs" />
      {children}
    </span>
  );
}

/** What the node is, the hop it is reached through, and whether it answers. */
export function NodeIdentityChips({ profile, displayName, reachedVia, isConnected, nodeDeviceId }: {
  profile: EffProfile;
  displayName: string;
  reachedVia: string | null | undefined;
  isConnected: boolean;
  nodeDeviceId: string | null;
}) {
  const reachedViaName = useReachedViaName(reachedVia ?? undefined);
  const brand = useNodeBrand({
    profile,
    title: displayName,
    reachedViaName,
    fcConnected: isConnected,
    nodeDeviceId,
  });
  return (
    <>
      {/* A narrow header drops the type where the hop needs the room. */}
      <Badge className={brand.subBadge && "@max-[920px]:hidden!"}>{brand.typeBadge}</Badge>
      {brand.subBadge && <Badge variant="info">{brand.subBadge}</Badge>}
      <StateChip level={brand.statusLevel} title={brand.statusSubject} testId="node-reach-chip">
        {brand.statusLine}
      </StateChip>
    </>
  );
}

/** Arm state and flight mode while the flight controller is reporting; that it
 * went silent when a session is open but its heartbeat stopped. */
export function NodeFcChip({ droneId, isConnected }: { droneId: string; isConnected: boolean }) {
  const t = useTranslations("nodeHeader");
  const armState = useNodeRegistryStore((s) => s.nodes[droneId]?.fc.armState);
  const flightMode = useNodeRegistryStore((s) => s.nodes[droneId]?.fc.flightMode);
  const fresh = useFcReporting(droneId);
  if (!isConnected) return null;
  if (!fresh) return <StateChip level="serious" testId="node-fc-chip">{t("fcSilent")}</StateChip>;
  if (armState === "armed") {
    return (
      <span
        data-testid="node-fc-chip"
        className={cn(CHIP, "bg-status-error/15 font-semibold uppercase text-status-error")}
      >
        {t("armed")}
        {flightMode && <span className="font-mono font-medium">{flightMode}</span>}
      </span>
    );
  }
  return (
    <StateChip level={armState === "disarmed" ? "good" : "idle"} testId="node-fc-chip">
      {t(armState === "disarmed" ? "disarmed" : "armUnknown")}
      {flightMode && <span className="font-mono">{flightMode}</span>}
    </StateChip>
  );
}

/** Whether this node's flight controller is heard right now, on the shared clock. */
function useFcReporting(droneId: string): boolean {
  const lastHeartbeat = useNodeRegistryStore((s) => s.nodes[droneId]?.fc.lastHeartbeat);
  const now = useClockStore((s) => s.now);
  return lastHeartbeat !== undefined && isFresh(lastHeartbeat, now);
}

/** Battery left, in the operator's own bands; hidden when nobody reports it. */
export function NodeBatteryChip({ droneId }: { droneId: string }) {
  const t = useTranslations("nodeHeader");
  const remaining = useNodeRegistryStore((s) => knownRemainingPct(s.nodes[droneId]?.fc.battery?.remaining));
  const sampledAt = useNodeRegistryStore((s) => s.nodes[droneId]?.fc.battery?.timestamp);
  const now = useClockStore((s) => s.now);
  const band = useBatteryBand(remaining);
  if (remaining === null || sampledAt === undefined || !isFresh(sampledAt, now)) return null;
  return (
    <span
      data-testid="node-battery-chip"
      aria-label={t("battery", { percent: Math.round(remaining) })}
      className={cn(
        CHIP,
        "tabular-nums",
        band === "critical"
          ? "bg-status-error/15 text-status-error"
          : band === "warning"
            ? "bg-status-warning/15 text-status-warning"
            : "bg-bg-tertiary/60 text-text-secondary",
      )}
    >
      <BatteryMedium size={13} aria-hidden />
      {Math.round(remaining)}%
    </span>
  );
}

/**
 * Leads to the aircraft setup wizard while this flight controller's ground
 * setup is not done. Only on the ground, and only where an agent's setup
 * engine reports it and sets this vehicle up: a direct-serial controller has
 * no engine. A narrow header shows the icon alone.
 */
export function AircraftSetupChip({ droneId }: { droneId: string }) {
  const profile = useNodeRegistryStore((s) => s.nodes[droneId]?.presence?.profile ?? null);
  const setup = useAgentFcSetup(droneId);
  const onGround = useShellModalsAllowed();
  const ground = setup?.status?.wizards.find((w) => w.id === "ground") ?? null;
  if (!setup?.status?.uid || !ground || ground.state === "done" || !onGround) return null;
  if (ground.blockers.includes("setup.blocker.unsupported_firmware")) return null;
  if (profile && !showsFcSurfaces(profile, true)) return null;
  const label = specString("setup.banner.title");
  return (
    <Link
      href={`${AIRCRAFT_SETUP_HREF}?drone=${encodeURIComponent(droneId)}`}
      data-testid="aircraft-setup-chip"
      aria-label={label}
      title={label}
      className={cn(
        CHIP,
        "bg-accent-primary/15 text-accent-primary transition-colors duration-press hover:bg-accent-primary/25 focus-ring",
      )}
    >
      <Wrench size={12} aria-hidden />
      <span className="@max-[920px]:hidden">{label}</span>
    </Link>
  );
}

/** Connects the node's agent while the panel shows it; visible from every
 * tab when the last connect did not reach the agent. Retried on its own; the
 * button retries now. */
export function NodeConnectChip({ focusDeviceId }: { focusDeviceId: string | null }) {
  const t = useTranslations("dronePanel");
  const tRoot = useTranslations();
  const fleetNodes = useFleetNodes();
  const focusEntry = fleetNodes.find((n) => n.deviceId === focusDeviceId) ?? null;
  const { connectFailing, retryNow } = useNodeConnect(focusDeviceId, focusEntry);
  if (!connectFailing) return null;
  return (
    <span className={cn(CHIP, "bg-status-error/15 text-status-error")}>
      <PlugZap size={11} aria-hidden="true" />
      {tRoot("nodeConsole.hero.offline")}
      <button
        type="button"
        onClick={retryNow}
        className="underline underline-offset-2 hover:text-status-error/80 cursor-pointer"
      >
        {t("retryConnect")}
      </button>
    </span>
  );
}

/**
 * Marks a node whose agent reports `sim: true`, so simulated telemetry is
 * never mistaken for a real airframe. Hidden when the agent reports false or
 * no status has arrived yet; every agent status carries the flag.
 */
export function NodeSimChip({ focusDeviceId }: { focusDeviceId: string | null }) {
  const t = useTranslations("dronePanel");
  const sim = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, focusDeviceId)?.sim === true,
  );
  if (!sim) return null;
  return (
    <span
      className={cn(CHIP, "bg-accent-primary/15 font-semibold text-accent-primary")}
      title={t("simChipTitle")}
    >
      {t("simChip")}
    </span>
  );
}
