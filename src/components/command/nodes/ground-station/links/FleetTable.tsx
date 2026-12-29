"use client";

/**
 * @module ground-station/links/FleetTable
 * @description Every drone of a ground station's fleet, one row each in slot
 * order: how it is linked, what it streams and what can be done to it. The rows
 * never re-sort, so a button stays where it was while the figures move. A figure
 * the station could not read is a dash, never a zero.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Ellipsis } from "lucide-react";
import { ageLabel } from "@/components/command/nodes/ground-station/CarriedDronesTab";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { NO_VALUE, toneAbove, type StatTone } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useWatchDetections } from "@/hooks/use-watch-detections";
import { memberHeardAt } from "@/lib/agent/fleet-carried";
import { useClockTick } from "@/lib/agent/freshness";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import type { FleetMember, FleetMembers, VideoTier } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { reading } from "@/lib/reading";
import { cn } from "@/lib/utils";
import { TIER_LABEL } from "@/lib/video/tier-label";
import { useClockStore } from "@/stores/clock-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetFocusLease, useFleetFocusStore } from "@/stores/fleet-focus-store";
import type { GroundFleet } from "@/stores/ground-station/fleet-members-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { hotspotName } from "./LinkCards";
import { RETRY, signalTone } from "./link-health";
import type { FleetOperations, MoveTarget } from "./use-fleet-operations";

const TONE: Partial<Record<StatTone, string>> = {
  warning: "text-status-warning",
  error: "text-status-error",
  muted: "text-text-tertiary",
};

const TIER_CHOICES = ["grid", "low", "thumb"] as const satisfies readonly VideoTier[];

const COLUMNS = ["drone", "link", "signal", "speed", "loss", "tier", "video", "boxes", "lastSeen"] as const;
const NUMERIC: ReadonlySet<string> = new Set(["signal", "speed", "loss", "video", "boxes"]);
/** Closer together on a narrow page, so that every column fits. */
const CELL = "px-2 @max-[840px]:px-1";
/** Where the table still scrolls sideways, the actions stay in reach. */
const ACTIONS = "@max-[840px]:sticky @max-[840px]:right-0 @max-[840px]:bg-bg-secondary";

function Cell({ value, tone = "default", numeric = false }: { value: ReactNode; tone?: StatTone; numeric?: boolean }) {
  const missing = value === null;
  return (
    <td
      className={cn(
        "py-1.5 whitespace-nowrap",
        CELL,
        numeric && "text-right font-mono tabular-nums",
        missing ? TONE.muted : (TONE[tone] ?? "text-text-secondary"),
      )}
    >
      {missing ? NO_VALUE : value}
    </td>
  );
}

/** Holds the drone at full quality while it is on and this page is open. */
function FocusToggle({ member, ctx, disabled }: { member: FleetMember; ctx: RequestContext; disabled: string | null }) {
  const t = useTranslations("fleetLinks");
  const { toast } = useToast();
  const { device_id: deviceId, name } = member;
  const [on, setOn] = useState(false);
  useFleetFocusLease(deviceId, ctx, on);

  // A refusal, or a place lost to a later focus, switches it off and says why.
  useEffect(() => {
    if (!on) return;
    return useFleetFocusStore.subscribe((s) => {
      const state = s.byDevice[deviceId];
      if (state?.granted !== false) return;
      toast(state.reason ?? t("focusLost", { name }), "warning");
      setOn(false);
    });
  }, [on, deviceId, name, toast, t]);

  return (
    <Button
      size="sm"
      variant={on ? "primary" : "secondary"}
      aria-pressed={on}
      aria-label={t("focusOn", { name })}
      disabled={!on && disabled !== null}
      title={disabled ?? undefined}
      onClick={() => setOn(!on)}
    >
      {t("focus")}
    </Button>
  );
}

/** Where a drone can be moved, and why a place cannot take it now. A drone on the
 * operator's router has no way onto a hotspot without a new join file. */
function moveTargets(
  doc: FleetMembers,
  member: FleetMember,
  t: (key: string, values: Record<string, string>) => string,
): (MoveTarget & { id: string; full: string | null })[] {
  const hotspots = member.via_router ? [] : doc.hotspots.filter((h) => h.up && h.id !== member.ap_id);
  const groups = doc.radio_groups.filter((g) => g.id !== member.group);
  return [
    ...hotspots.map((h) => {
      const name = t("hotspot", { name: hotspotName(h.id) });
      const full = h.stations !== null && h.stations >= h.max_stations ? t("full", { name }) : null;
      return { id: `ap:${h.id}`, name, to: { ap_id: h.id }, full };
    }),
    ...groups.map((g) => ({
      id: `group:${g.id}`,
      name: t("group", { name: hotspotName(g.id) }),
      to: { group: g.id },
      full: null,
    })),
  ];
}

function Row({ member, fleet, ctx, operations }: {
  member: FleetMember;
  fleet: GroundFleet;
  ctx: RequestContext;
  operations: FleetOperations;
}) {
  const t = useTranslations("fleetLinks");
  const tVideo = useTranslations("fleetVideo");
  const tHeard = useTranslations("groundStationOverview.carriedDrones");
  const now = useClockStore((s) => s.now);
  const { name, video, tier } = member;

  const heardAt = memberHeardAt(member, fleet);
  // What stops an action: a silent station stops every one, a missing link the
  // ones that need the drone, an armed drone the ones that cut its link.
  const silent = fleet.stale ? t("stationSilent") : null;
  const unlinked = silent ?? (member.bearer === "none" ? t("noLinkReason", { name }) : null);
  const held = silent ?? operations.blockedBy(member);

  const place =
    member.bearer === "wifi"
      ? member.via_router
        ? t("router")
        : member.ap_id === null
          ? tVideo("linkWifi")
          : t("wifiOn", { name: hotspotName(member.ap_id) })
      : member.bearer === "rtl"
        ? member.group === null
          ? tVideo("linkRadio")
          : t("radioOn", { name: hotspotName(member.group) })
        : tVideo("linkNone");
  const kbps =
    video.grid_kbps === null && video.main_kbps === null ? null : (video.grid_kbps ?? 0) + (video.main_kbps ?? 0);
  const targets = moveTargets(fleet.doc, member, t);
  const item = (id: string, label: string, title: string | null) => ({
    id,
    label,
    disabled: title !== null,
    title: title ?? undefined,
  });

  return (
    <tr className="border-b border-border-default last:border-b-0 hover:bg-bg-tertiary/40">
      <td className={cn("py-1.5 whitespace-nowrap", CELL)}>
        <span className="mr-2 inline-block w-5 text-right font-mono text-text-tertiary tabular-nums @max-[840px]:mr-1">{member.slot}</span>
        <button
          type="button"
          className="cursor-pointer font-medium text-text-primary hover:text-accent-primary hover:underline focus-ring"
          onClick={() => useDroneManager.getState().selectDrone(nodeIdForDevice(member.device_id))}
        >
          {name}
        </button>
      </td>
      <Cell
        value={
          <span className="flex items-center gap-1.5">
            {place}
            {member.link_note && (
              <span title={member.link_note} className="max-w-64 truncate text-text-tertiary">
                {member.link_note}
              </span>
            )}
          </span>
        }
        tone={member.bearer === "none" ? "muted" : "default"}
      />
      <Cell numeric value={reading(member.signal_dbm, "dBm")} tone={signalTone(member.signal_dbm)} />
      <Cell numeric value={reading(member.rx_mbps, "Mbps")} />
      <Cell numeric value={reading(member.retry_pct, "%")} tone={toneAbove(member.retry_pct, RETRY)} />
      <td className="px-1 py-1">
        <DropdownMenu
          trigger={
            <button
              type="button"
              aria-label={t("tierOf", { name, tier: tVideo(TIER_LABEL[tier]) })}
              className="flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 whitespace-nowrap text-text-secondary hover:bg-bg-tertiary hover:text-text-primary focus-ring"
            >
              {tVideo(TIER_LABEL[tier])}
              <ChevronDown size={12} className="shrink-0" aria-hidden />
            </button>
          }
          items={[
            { ...item("auto", t("tierAuto"), silent), icon: <Tick on={!member.tier_pinned} /> },
            { id: "line", label: "", divider: true },
            ...TIER_CHOICES.map((choice) => ({
              ...item(choice, tVideo(TIER_LABEL[choice]), silent),
              icon: <Tick on={member.tier_pinned && tier === choice} />,
            })),
          ]}
          onSelect={(id) => operations.setTier(member, TIER_CHOICES.find((choice) => choice === id) ?? null)}
        />
      </td>
      <Cell numeric value={kbps === null ? null : reading(kbps / 1000, "Mbps", 1)} />
      <Cell numeric value={reading(member.detections_hz, "Hz")} />
      <Cell value={heardAt === null ? null : ageLabel(heardAt, now, tHeard)} />
      <td className={cn("py-1", CELL, ACTIONS)}>
        <div className="flex items-center justify-end gap-1">
          <FocusToggle member={member} ctx={ctx} disabled={unlinked} />
          <DropdownMenu
            align="right"
            trigger={
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={t("actionsFor", { name })}
                title={member.moving ? t("moving", { name }) : undefined}
                // The station finishes a move even when nobody waits for its answer.
                loading={member.moving || operations.busy.has(member.device_id)}
                icon={<Ellipsis size={14} aria-hidden />}
              />
            }
            items={[
              ...targets.map((target) =>
                item(target.id, t("moveTo", { place: target.name }), unlinked ?? held ?? target.full),
              ),
              item("restart", t("restartVideo"), unlinked),
              item("rename", t("rename"), silent),
              { id: "line", label: "", divider: true },
              { ...item("remove", t("remove"), held), danger: true },
            ]}
            onSelect={(id) => {
              const target = targets.find((candidate) => candidate.id === id);
              if (target) operations.ask({ kind: "move", member, target });
              else if (id === "rename") operations.rename(member);
              else if (id === "restart" || id === "remove") operations.ask({ kind: id, member });
            }}
          />
        </div>
      </td>
    </tr>
  );
}

/** Keeps the names of a menu on one line whichever is chosen. */
function Tick({ on }: { on: boolean }) {
  return <Check size={12} aria-hidden className={on ? undefined : "invisible"} />;
}

export function FleetTable({ fleet, ctx, operations }: {
  fleet: GroundFleet;
  ctx: RequestContext;
  operations: FleetOperations;
}) {
  const t = useTranslations("fleetLinks");
  const { members } = fleet.doc;
  // The station only receives boxes while somebody shows them.
  useWatchDetections(useMemo(() => members.map((m) => m.device_id), [members]));
  useClockTick();
  // A drone's own flight link can say it is armed before the next table does.
  useNodeRegistryStore((s) => members.map((m) => s.nodes[nodeIdForDevice(m.device_id)]?.fc.armState).join());

  return (
    <div className={cn("overflow-x-auto", fleet.stale && "opacity-60")}>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border-default text-2xs text-text-tertiary">
            {COLUMNS.map((column) => (
              <th
                key={column}
                scope="col"
                className={cn("py-1.5 font-medium whitespace-nowrap", CELL, NUMERIC.has(column) ? "text-right" : "text-left")}
              >
                {t(`column.${column}`)}
              </th>
            ))}
            <th scope="col" className={cn("py-1.5 text-right font-medium", CELL, ACTIONS)}>
              {t("column.actions")}
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <Row key={member.device_id} member={member} fleet={fleet} ctx={ctx} operations={operations} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
