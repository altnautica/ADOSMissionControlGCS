"use client";

/**
 * @module fc/inav/INavMissionPage
 * @description The mission in the planner as iNav counts it, on a map, with a read from
 * the vehicle. Editing stays in the planner.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Meter } from "@/components/ui/meter";
import { StatRow } from "@/components/ui/stat";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { useLinkRead } from "@/hooks/use-link-read";
import { FC_ITEM_COUNT_LIMITS } from "@/lib/validation/fc-item-count";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useMissionStore } from "@/stores/mission-store";


const MapVisual = dynamic(() => import("@/components/fc/visuals/MapVisual").then((m) => m.MapVisual), { ssr: false });

/** The iNav action each planner command becomes; `fcTables.missionAction.*`. */
const ACTIONS: Record<string, string> = {
  WAYPOINT: "waypoint", TAKEOFF: "waypoint", LOITER: "hold", LOITER_TIME: "holdTimed", RTL: "returnHome", LAND: "land",
  ROI: "pointOfInterest", DO_JUMP: "jump", CONDITION_YAW: "heading",
};

export function INavMissionPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const tNav = useTranslations("planner.navCommand");
  const tAction = useTranslations("planner.actions.cmd");
  const router = useRouter();
  const protocol = useDroneManager(selectSelectedProtocol);
  const waypoints = useMissionStore((s) => s.waypoints);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const readFromVehicle = async () => {
    if (!protocol) return;
    setLoading(true);
    await useMissionStore.getState().downloadMission();
    // A failed read leaves the plan as it was.
    setFailed(useMissionStore.getState().downloadState === "error");
    setLoading(false);
  };
  // A read replaces the plan, so the page only starts one over an empty plan.
  useLinkRead(readFromVehicle, waypoints.length === 0);

  // Every waypoint and every action attached to one is an iNav waypoint.
  const known = (command: string, name: () => string) =>
    (ACTIONS[command] ? t(`missionAction.${ACTIONS[command]}`) : t("missionAction.unsupported", { command: name() }));
  const items = waypoints.flatMap(({ command = "WAYPOINT", actions = [] }) => [
    known(command, () => tNav(command)),
    ...actions.map((action) => known(action.command, () => (action.command === "RAW" ? `MAV_CMD ${action.rawCommand}` : tAction(action.command)))),
  ]);
  const counts = Map.groupBy(items, (label) => label);
  const placed = waypoints.filter((wp) => wp.lat !== 0 || wp.lon !== 0);
  return (
    <FcPage
      id="inav-mission"
      title={tPage("mission")}
      help={tPage("missionHelp")}
      actions={<Button variant="primary" size="sm" onClick={() => router.push("/plan")}>{t("openPlanner")}<ArrowRight size={13} /></Button>}
      loading={loading}
      error={failed ? t("missionReadFailed") : null}
      onRefresh={() => (waypoints.length > 0 ? setConfirming(true) : void readFromVehicle())}
      visual={
        <MapVisual
          points={placed.map((wp, i) => ({ id: wp.id, at: [wp.lat, wp.lon], label: String(i + 1) }))}
          lines={[{ id: "route", points: placed.map((wp) => [wp.lat, wp.lon] as const) }]}
        />
      }
    >
      <FcGroups count={2}>
        <Card title={t("missionSize")} className="h-auto">
          <Meter label={t("missionItems")} value={(items.length / FC_ITEM_COUNT_LIMITS.inav) * 100} detail={t("used", { used: items.length, max: FC_ITEM_COUNT_LIMITS.inav })} />
        </Card>
        <Card title={t("missionActions")} state={items.length === 0 ? "empty" : "ready"} emptyText={t("noMission")} className="h-auto">
          {[...counts].map(([label, list]) => <StatRow key={label} label={label} value={list.length} />)}
        </Card>
      </FcGroups>
      <ConfirmDialog
        open={confirming}
        title={t("replacePlan")}
        message={t("replacePlanBody", { count: waypoints.length })}
        confirmLabel={t("replacePlanConfirm")}
        variant="primary"
        onConfirm={() => {
          setConfirming(false);
          void readFromVehicle();
        }}
        onCancel={() => setConfirming(false)}
      />
    </FcPage>
  );
}
