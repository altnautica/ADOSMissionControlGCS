"use client";

/**
 * @module ground-station/links/LinkCards
 * @description One card per hotspot radio, one for the operator's router and one
 * per long-range radio group. A
 * hotspot card draws its places, because a radio takes a fixed number of drones:
 * each taken place is one drone, coloured by its link. A figure the station
 * could not read is a dash.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { RadioTower, Router, Wifi } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { NO_VALUE, StatRow, toneAbove } from "@/components/ui/stat";
import type { FleetMember, HotspotView, RadioGroupView, RouterView } from "@/lib/api/ground-station/fleet-members";
import { reading } from "@/lib/reading";
import { cn } from "@/lib/utils";
import { linkLevel, type LinkLevel } from "./link-health";

const SEAT: Record<LinkLevel, string> = {
  good: "bg-accent-primary",
  weak: "bg-status-warning",
  poor: "bg-status-error",
  none: "bg-text-tertiary",
};

/** Loss on a radio group that shows in the picture, percent. */
const GROUP_LOSS = { warn: 2, crit: 10 };

/** The name an operator knows a hotspot by: `a` reads as A. */
export const hotspotName = (id: string) => id.toUpperCase();

function Seats({ hotspot, members }: { hotspot: HotspotView; members: readonly FleetMember[] }) {
  const t = useTranslations("fleetLinks");
  // A client that is no drone of the fleet (a laptop) takes a place too.
  const others = Math.max(0, (hotspot.stations ?? 0) - members.length);
  const free = Math.max(0, hotspot.max_stations - members.length - others);
  const count = t("places", { taken: hotspot.stations ?? NO_VALUE, max: hotspot.max_stations });
  return (
    <div>
      <div className="flex h-5 gap-0.5" role="img" aria-label={count}>
        {members.map((m) => (
          <span key={m.device_id} title={m.name} className={cn("flex-1 rounded-sm", SEAT[linkLevel(m)])} />
        ))}
        {Array.from({ length: others }, (_, i) => (
          <span key={`other-${i}`} title={t("otherDevice")} className="flex-1 rounded-sm bg-text-tertiary/60" />
        ))}
        {Array.from({ length: free }, (_, i) => (
          <span key={`free-${i}`} className="flex-1 rounded-sm bg-bg-tertiary" />
        ))}
      </div>
      <p className="mt-1 text-xs text-text-secondary tabular-nums">{count}</p>
    </div>
  );
}

export function HotspotCard({ hotspot, members, stale }: {
  hotspot: HotspotView;
  /** The drones on this hotspot, in slot order. */
  members: readonly FleetMember[];
  stale: boolean;
}) {
  const t = useTranslations("fleetLinks");
  return (
    <Card
      title={t("hotspot", { name: hotspotName(hotspot.id) })}
      icon={Wifi}
      state={stale ? "stale" : "ready"}
      bodyClassName="gap-3"
      trailing={
        <span className="text-xs text-text-secondary tabular-nums">
          {t("channel", { channel: hotspot.channel, width: hotspot.width_mhz })}
        </span>
      }
    >
      <Seats hotspot={hotspot} members={members} />
      <Meter label={t("busy")} value={hotspot.busy_pct} warn={50} crit={70} stale={stale} />
      {!hotspot.up && (
        <p role="alert" className="text-xs text-status-error">
          {hotspot.error ?? t("hotspotDown")}
        </p>
      )}
    </Card>
  );
}

/** The operator's router: the station does not run it, so there is no channel and
 * no number of places, only what its drones say. */
export function RouterCard({ router, stale }: { router: RouterView; stale: boolean }) {
  const t = useTranslations("fleetLinks");
  const tRouter = useTranslations("hardware.fleetRouter");
  return (
    <Card
      title={tRouter("title")}
      icon={Router}
      state={stale ? "stale" : "ready"}
      bodyClassName="gap-3"
      trailing={
        <span className="min-w-0 truncate text-xs text-text-secondary" title={router.ssid}>
          {router.ssid}
        </span>
      }
    >
      <div>
        <StatRow label={tRouter("address")} value={router.addr} />
        {router.aps.map((ap) => (
          <StatRow
            key={ap.id}
            text
            label={t("accessPoint", { bssid: ap.bssid })}
            value={[t("routerDrones", { count: ap.drones }), ap.down > 0 && t("lessQuality")].filter(Boolean).join(", ")}
            tone={ap.down > 0 ? "warning" : "default"}
          />
        ))}
      </div>
      {router.aps.length === 0 && !router.problem && (
        <p className="text-xs text-text-tertiary">{t("noRouterDrones")}</p>
      )}
      {router.problem && (
        <p role="alert" className="text-xs text-status-error">
          {router.problem}
        </p>
      )}
    </Card>
  );
}

export function RadioGroupCard({ group, stale }: { group: RadioGroupView; stale: boolean }) {
  const t = useTranslations("fleetLinks");
  return (
    <Card
      title={t("group", { name: hotspotName(group.id) })}
      icon={RadioTower}
      state={stale ? "stale" : "ready"}
      bodyClassName="gap-2"
      trailing={<span className="text-xs text-text-secondary tabular-nums">{t("groupChannel", { channel: group.channel })}</span>}
    >
      <ul className="flex flex-wrap gap-1.5">
        {group.adapters.map((a) => (
          <li
            key={a.id}
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-2xs",
              a.up ? "bg-bg-tertiary text-text-secondary" : "bg-status-error/10 text-status-error",
            )}
          >
            {a.up ? t(`adapter.${a.role}`, { id: a.id }) : t("adapter.down", { id: a.id })}
          </li>
        ))}
      </ul>
      <Meter label={t("busy")} value={group.busy_pct} warn={50} crit={70} stale={stale} />
      <div>
        <StatRow label={t("drones")} value={group.drones} />
        <StatRow
          label={t("column.loss")}
          value={reading(group.loss_pct, "%", 1)}
          tone={toneAbove(group.loss_pct, GROUP_LOSS)}
        />
      </div>
    </Card>
  );
}
