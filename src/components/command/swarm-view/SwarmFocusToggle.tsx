"use client";

/**
 * @module command/swarm-view/SwarmFocusToggle
 * @description Full quality for one drone, on and off. It lights up only once
 * the ground station granted it; a refusal shows the station's reason.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Crosshair } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFleetFocusStore } from "@/stores/fleet-focus-store";
import { useFleetMember } from "@/stores/ground-station/fleet-members-store";
import type { SwarmFocus } from "./use-swarm-focus";

export function SwarmFocusToggle({ deviceId, focus }: { deviceId: string | null; focus: SwarmFocus }) {
  const t = useTranslations("swarmView.focus");
  const station = useFleetMember(deviceId);
  const held = deviceId !== null && focus.held.has(deviceId);
  const state = useFleetFocusStore((s) => (deviceId ? s.byDevice[deviceId] : undefined));
  const pending = held && state?.granted == null;
  const granted = held && state?.granted === true;
  const refused = held && state?.granted === false;
  const disabled = deviceId === null || (!held && station === null);

  const title = granted
    ? t("on")
    : refused
      ? t("refused", { reason: state?.reason ?? "" })
      : pending
        ? t("asking")
        : disabled
          ? t("unavailable")
          : station?.member.focus
            ? t("elsewhere")
            : t("take");

  return (
    <button
      type="button"
      onClick={() => deviceId && focus.toggle(deviceId)}
      disabled={disabled}
      aria-pressed={held}
      title={title}
      className={cn(
        "inline-flex items-center justify-center rounded p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary disabled:opacity-40",
        granted
          ? "bg-accent-primary/15 text-accent-primary"
          : refused
            ? "bg-status-warning/15 text-status-warning"
            : "text-text-tertiary hover:text-text-primary",
      )}
    >
      <Crosshair size={13} className={pending ? "animate-pulse" : undefined} />
      <span className="sr-only">{title}</span>
    </button>
  );
}
