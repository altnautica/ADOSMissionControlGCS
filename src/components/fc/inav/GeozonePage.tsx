"use client";

/**
 * @module fc/inav/GeozonePage
 * @description iNav's geozones, drawn on the map: polygons corner by corner, circles
 * by centre and radius.
 * @license GPL-3.0-only
 */

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumberCell, RemoveButton, Row, SelectCell, ToggleCell, asDegrees, optionsFrom, removeAt, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { GEOZONE_MAX, GEOZONE_SHAPE, GEOZONE_TYPE, GEOZONE_VERTICES_MAX, newZone, verticesUsed, zoneChanges, zoneProblem, zonesFromFc, type EditedZone } from "@/lib/inav/geozones";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { inavGeozoneFields } from "@/components/fc/pages/inav-table-fields";
import { FeatureOffNotice } from "./FeatureOffNotice";
import { INAV_FEATURE } from "./inav-features";
import type { LatLng } from "@/components/fc/visuals/MapVisual";


const MapVisual = dynamic(() => import("@/components/fc/visuals/MapVisual").then((m) => m.MapVisual), { ssr: false });

interface Geozones {
  zones: EditedZone[];
  held: HeldSettings;
}
const EMPTY: Geozones = { zones: [], held: NO_SETTINGS };
const count = (draft: Geozones, saved: Geozones) => countRows(draft.zones, saved.zones) + heldChanges(draft.held, saved.held);
/** Centimetres; what a circle starts with. */
const FIRST_RADIUS = 10_000;

export function GeozonePage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const [picked, setPicked] = useState<number | null>(null);
  const fields = useHeldFields(inavGeozoneFields);
  const read = useCallback(async (protocol: DroneProtocol): Promise<Geozones> => {
    try {
      const { zones, vertices } = await inavOf(protocol).downloadGeozones();
      return { zones: zonesFromFc(zones, vertices), held: await readHeld(protocol, inavGeozoneFields) };
    } catch (err) {
      throw isMspRefusal(err) ? new Error(t("geozonesNeed")) : err;
    }
  }, [t]);
  const write = useCallback(async (protocol: DroneProtocol, draft: Geozones, saved: Geozones) => {
    await fields.write(protocol, draft.held, saved.held);
    if (countRows(draft.zones, saved.zones) === 0) return;
    const { zones, vertices } = zoneChanges(draft.zones, saved.zones);
    accepted(await inavOf(protocol).uploadGeozones(zones, vertices));
    noteRestartNeeded(protocol, tPage("geozones"));
  }, [tPage, fields]);
  const problemText = (zone: EditedZone) => {
    const problem = zoneProblem(zone);
    return problem && t(`zoneProblem.${problem}`, { n: zone.number + 1 });
  };
  const { draft: { zones, held }, saved, setDraft, hasLoaded, page } = useDraftPage<Geozones>({
    id: "geozone", initial: EMPTY, read, write, count,
    problem: ({ zones, held }, before) => {
      const shape = zones.map(problemText).find((text) => text !== null);
      if (shape) return shape;
      const used = verticesUsed(zones);
      return used > GEOZONE_VERTICES_MAX ? t("zoneVertices", { used, max: GEOZONE_VERTICES_MAX }) : fields.problem(held, before.held);
    },
  });
  const setZones = (next: (zones: EditedZone[]) => EditedZone[]) => setDraft((d) => ({ ...d, zones: next(d.zones) }));
  const at = Math.max(0, zones.findIndex((z) => z.number === picked));
  const zone: EditedZone | undefined = zones[at];
  const locked = page.loading;
  const change = (patch: Partial<EditedZone>) => setZones((d) => replaceAt(d, at, patch));
  const circle = zone?.shape === GEOZONE_SHAPE.CIRCULAR;
  const press = ([lat, lon]: LatLng) => {
    if (circle) change({ corners: [{ lat, lon }], radius: zone.radius || FIRST_RADIUS });
    else change({ corners: [...zone.corners, { lat, lon }] });
  };
  const add = () => {
    const next = newZone(zones);
    setZones((d) => [...d, next]);
    setPicked(next.number);
  };
  const isChanged = (key: keyof EditedZone) => {
    const before = saved.zones.find((z) => z.number === zone?.number);
    return zone !== undefined && before?.[key] !== zone[key];
  };
  return (
    <FcPage
      id="geozone"
      title={tPage("geozones")}
      help={tPage("geozonesHelp")}
      visual={
        <MapVisual
          areas={zones.map((z) => ({
            id: String(z.number), points: z.corners.map((c) => [c.lat, c.lon] as const), selected: z.number === zone?.number,
            radius: z.shape === GEOZONE_SHAPE.CIRCULAR ? z.radius / 100 : undefined, tone: z.type === GEOZONE_TYPE.INCLUSIVE ? "keep" : "avoid",
          }))}
          points={(zone?.corners ?? []).map((corner, i) => ({
            id: `${zone.number}-${i}`, at: [corner.lat, corner.lon], label: circle ? "+" : String(i + 1),
            onMove: ([lat, lon]) => change({ corners: replaceAt(zone.corners, i, { lat, lon }) }),
          }))}
          onPress={zone && !locked ? press : undefined}
          hint={zone && t(circle ? "pressForCentre" : "pressForCorner")}
        />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        <FeatureOffNotice bit={INAV_FEATURE.GEOZONE} />
        <Card
          title={t("zones")}
          state={!hasLoaded ? "loading" : zones.length === 0 ? "empty" : "ready"}
          emptyText={t("noZones")}
          className="h-auto"
          trailing={<Button variant="secondary" size="sm" icon={<Plus size={13} />} disabled={locked || !hasLoaded || zones.length >= GEOZONE_MAX} onClick={add}>{t("addZone")}</Button>}
        >
          {zones.map((z, i) => (
            <div key={z.number} className={cn("flex items-center gap-2 rounded-md pr-1", z.number === zone?.number && "bg-bg-tertiary")}>
              <button type="button" aria-pressed={z.number === zone?.number} onClick={() => setPicked(z.number)}
                className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs focus-ring">
                <span className={cn("size-2 shrink-0 rounded-full", z.type === GEOZONE_TYPE.INCLUSIVE ? "bg-status-success" : "bg-status-error")} />
                <span className="text-text-primary">{t("zone", { n: z.number + 1 })}</span>
                <span className="truncate text-text-tertiary">{t(z.type === GEOZONE_TYPE.INCLUSIVE ? "stayInside" : "keepOut")}</span>
                <span className="ml-auto font-mono text-text-tertiary">{z.minAlt / 100}–{z.maxAlt === 0 ? "∞" : z.maxAlt / 100} m</span>
              </button>
              <RemoveButton label={t("removeZone", { n: z.number + 1 })} disabled={locked} onClick={() => setZones((d) => removeAt(d, i))} />
            </div>
          ))}
        </Card>
        {zone && (
          <Card title={t("zone", { n: zone.number + 1 })} className="h-auto">
            <Row label={t("zoneType")} changed={isChanged("type")}>
              <SelectCell label={t("zoneType")} value={zone.type} options={optionsFrom([t("keepOut"), t("stayInside")])} disabled={locked} onChange={(type) => change({ type })} />
            </Row>
            <Row label={t("shape")} changed={isChanged("shape")}>
              {/* Corners and a centre are not interchangeable: another shape starts over. */}
              <SelectCell label={t("shape")} value={zone.shape} options={optionsFrom([t("circle"), t("polygon")])} disabled={locked}
                onChange={(shape) => change({ shape, corners: [], radius: 0 })} />
            </Row>
            <Row label={t("fenceAction")} changed={isChanged("fenceAction")}>
              <SelectCell label={t("fenceAction")} value={zone.fenceAction} options={optionsFrom([t("nothing"), t("avoid"), t("holdPosition"), t("returnHome")])} disabled={locked} onChange={(fenceAction) => change({ fenceAction })} />
            </Row>
            <Row label={t("floor")} changed={isChanged("minAlt")}><NumberCell label={t("floor")} value={zone.minAlt} scale={0.01} unit="m" disabled={locked} onChange={(minAlt) => change({ minAlt })} /></Row>
            <Row label={t("ceiling")} help={t("ceilingHelp")} changed={isChanged("maxAlt")}><NumberCell label={t("ceiling")} value={zone.maxAlt} scale={0.01} unit="m" disabled={locked} onChange={(maxAlt) => change({ maxAlt })} /></Row>
            <Row label={t("seaLevel")} help={t("seaLevelHelp")} changed={isChanged("isSeaLevelRef")}><ToggleCell label={t("seaLevel")} checked={zone.isSeaLevelRef} disabled={locked} onChange={(isSeaLevelRef) => change({ isSeaLevelRef })} /></Row>
            {circle && <Row label={t("radius")} changed={isChanged("radius")}><NumberCell label={t("radius")} value={zone.radius} scale={0.01} min={0} unit="m" disabled={locked} onChange={(radius) => change({ radius })} /></Row>}
            {zone.corners.map((corner, i) => (
              <div key={i} className="flex min-h-9 items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-text-tertiary">{circle ? t("centre") : t("corner", { n: i + 1 })}</span>
                {(["lat", "lon"] as const).map((axis) => (
                  <NumberCell key={axis} label={`${t(axis === "lat" ? "latitude" : "longitude")} ${i + 1}`} value={corner[axis]} integer={false} step={0.0001} format={asDegrees} disabled={locked}
                    min={axis === "lat" ? -90 : -180} max={axis === "lat" ? 90 : 180} onChange={(v) => change({ corners: replaceAt(zone.corners, i, { [axis]: v }) })} />
                ))}
                {!circle && <RemoveButton label={t("removeCorner", { n: i + 1 })} disabled={locked} onClick={() => change({ corners: removeAt(zone.corners, i) })} />}
              </div>
            ))}
            {problemText(zone) && <p className="mt-1 text-xs text-status-warning">{problemText(zone)}</p>}
          </Card>
        )}
        {fields.cards(held, saved.held, locked, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
      </div>
    </FcPage>
  );
}
