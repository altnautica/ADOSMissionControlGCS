"use client";

/**
 * Settings › Aircraft setup: pick a drone with an agent, then run its
 * agent-run setup wizards. The page names the drone it acts on.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { ConfigPage } from "@/components/config/ConfigPage";
import { DroneChoice } from "@/components/config/DroneChoice";
import { AircraftSetupForDrone } from "@/components/drone-detail/AircraftSetupForDrone";
import { Select } from "@/components/ui/select";
import { resolveRelayReach } from "@/lib/nodes/relay-reach";
import { useDroneManager } from "@/stores/drone-manager";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";

const FLEET_EQUAL = fleetFieldsEqual(["name", "profile", "directDeviceId", "reachedVia"]);

export default function AircraftSetupPage() {
  const t = useTranslations("aircraftSetup");
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const selectDrone = useDroneManager((s) => s.selectDrone);
  const fleet = useFleetDrones(selectFleet, FLEET_EQUAL);
  // The fleet also holds ground stations, visors and workstations. A node that
  // has not said what it is stays on the list.
  const drones = useMemo(
    () => fleet.filter((d) => ["drone", "unknown"].includes(d.profile ?? "unknown")),
    [fleet],
  );
  const router = useRouter();
  // `?drone=<id>` names the drone, so a reload or a shared link opens the
  // same drone's setup instead of an empty page; `&step=<id>` opens that
  // step (an alert's "Open setup").
  const params = useSearchParams();
  const urlDrone = params?.get("drone") ?? null;
  const urlStep = params?.get("step") ?? undefined;
  // The link's drone, once asked for: the switch may be declined, and a fleet
  // update must not ask again.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (urlDrone === droneId) askedFor.current = null;
    else if (urlDrone && urlDrone !== askedFor.current && drones.some((d) => d.id === urlDrone)) {
      askedFor.current = urlDrone;
      selectDrone(urlDrone);
    }
  }, [urlDrone, droneId, drones, selectDrone]);

  // Fleet rows with an agent: the wizards run on the drone's agent.
  const withAgent = useMemo(
    () =>
      drones.filter(
        (d) =>
          d.directDeviceId != null ||
          resolveRelayReach({ agentDeviceId: null, reachedVia: d.reachedVia, droneDeviceId: d.id }) !== null,
      ),
    [drones],
  );
  const selected = droneId ? drones.find((d) => d.id === droneId) : undefined;

  const pick = (id: string) => {
    selectDrone(id, () => router.replace(`/config/aircraft-setup?drone=${encodeURIComponent(id)}`));
  };

  return (
    <ConfigPage
      titleKey="aircraftSetup"
      help={t("description")}
      actions={
        <div className="w-56">
          <Select
            ariaLabel={t("pickDrone")}
            value={selected ? selected.id : ""}
            options={withAgent.map((d) => ({ value: d.id, label: d.name }))}
            placeholder={withAgent.length === 0 ? t("noDronesWithAgent") : t("pickDronePlaceholder")}
            disabled={withAgent.length === 0}
            onChange={pick}
          />
        </div>
      }
    >
      {selected ? (
        <AircraftSetupForDrone droneId={selected.id} droneName={selected.name} initialStep={urlStep} />
      ) : (
        <DroneChoice
          title={t("pickDronePlaceholder")}
          emptyText={t("noDronesWithAgent")}
          drones={withAgent}
          onPick={pick}
        />
      )}
    </ConfigPage>
  );
}
