"use client";

/**
 * @module AgentFeedTileBadges
 * @description What stands on a wall tile's name strip and under it: the link
 * that carries the node, its battery, and a chip for each state that needs
 * attention. A healthy, disarmed drone shows no chip at all.
 * @license GPL-3.0-only
 */

import type { ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { Cable, Radio, Unplug, Wifi, type LucideIcon } from "lucide-react";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { NO_VALUE } from "@/components/ui/stat";
import { useBatteryBand } from "@/lib/battery-bands";
import { cn } from "@/lib/utils";
import type { TileModel } from "./agent-feed-tile-format";

type TileBearer = NonNullable<TileModel["bearer"]>;

const BEARER_ICON: Record<TileBearer, LucideIcon> = { wifi: Wifi, rtl: Radio, none: Unplug, direct: Cable };
const BEARER_LABEL: Record<TileBearer, string> = {
  wifi: "bearerWifi",
  rtl: "bearerRadio",
  none: "noLink",
  direct: "bearerDirect",
};

export function BearerIcon({ bearer }: { bearer: TileBearer }) {
  const t = useTranslations("commandFleet");
  const Icon = BEARER_ICON[bearer];
  const label = t(BEARER_LABEL[bearer]);
  return (
    <span role="img" aria-label={label} title={label} className="shrink-0">
      <Icon size={13} aria-hidden className={bearer === "none" ? "text-status-error" : "text-on-media/80"} />
    </span>
  );
}

/** Severity from the operator's configured thresholds, as on the fleet board. */
export function TileBattery({ remaining }: { remaining: number | null }) {
  const t = useTranslations("commandFleet");
  const band = useBatteryBand(remaining);
  return (
    <span
      title={t("battery")}
      className={cn(
        "ml-auto shrink-0 tabular-nums",
        band === "critical" ? "text-status-error" : band === "warning" ? "text-status-warning" : "text-on-media/80",
      )}
    >
      <span className="sr-only">{t("battery")} </span>
      {remaining === null ? NO_VALUE : `${remaining}%`}
    </span>
  );
}

const ROLE_LABEL = { direct: "roleDirect", relay: "roleRelay", receiver: "roleReceiver" } as const;

/** A chip that stays readable over a bright picture: its own tint is faint. */
function MediaChip(props: ComponentProps<typeof LinkChip>) {
  return (
    <span className="inline-flex rounded-sm bg-scrim/70">
      <LinkChip {...props} />
    </span>
  );
}

export function TileBadges({ model }: { model: TileModel }) {
  const t = useTranslations("commandFleet");
  const { liveness, radio } = model;
  return (
    <>
      {model.armed && <MediaChip tone="error">{t("armed")}</MediaChip>}
      {liveness !== "live" && (
        <MediaChip tone={liveness === "stale" ? "warning" : "muted"}>
          {t(liveness)}
          <span className="tabular-nums">{model.heard}</span>
        </MediaChip>
      )}
      {model.fcMissing && <MediaChip>{t("fcOff")}</MediaChip>}
      {model.role && <MediaChip>{t(ROLE_LABEL[model.role])}</MediaChip>}
      {radio && (
        <MediaChip tone={radio === "unproven" ? "warning" : radio === "up" ? "success" : "muted"}>
          {radio === "unproven" ? t("linkUnverified") : radio === "up" ? t("linked") : t("noLink")}
        </MediaChip>
      )}
    </>
  );
}
