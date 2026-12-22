"use client";

/**
 * Settings › Aircraft setup: pick a drone with an agent, then run its
 * agent-run setup wizards. The page names the drone it acts on.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { ConfigPage } from "@/components/config/ConfigPage";
import { AircraftSetupForDrone } from "@/components/drone-detail/AircraftSetupForDrone";
import { Card } from "@/components/ui/card";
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
        <Card
          title={t("pickDronePlaceholder")}
          state={withAgent.length === 0 ? "empty" : "ready"}
          emptyText={t("noDronesWithAgent")}
          bodyClassName="grid gap-2 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-3"
        >
          {withAgent.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => pick(d.id)}
              className="focus-ring flex items-center justify-between gap-2 rounded-md bg-bg-tertiary/50 px-3 py-2.5 text-left text-ui text-text-primary hover:bg-bg-tertiary pointer-coarse:min-h-12"
            >
              <span className="truncate">{d.name}</span>
              <ChevronRight size={14} className="shrink-0 text-text-tertiary" aria-hidden />
            </button>
          ))}
        </Card>
      )}
    </ConfigPage>
  );
}
