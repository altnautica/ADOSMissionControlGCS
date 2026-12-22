"use client";

/**
 * @module fc/inav/FwApproachPage
 * @description iNav's fixed-wing landing approaches. The first ones belong to the
 * safehomes and are drawn on them; the rest to landing waypoints of a mission.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { NumberCell, Row, SelectCell, ToggleCell, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import type { LatLng, MapLine } from "@/components/fc/visuals/MapVisual";
import { INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavFwApproach, INavSafehome } from "@/lib/protocol/types/inav";
import { cn } from "@/lib/utils";


const MapVisual = dynamic(() => import("@/components/fc/visuals/MapVisual").then((m) => m.MapVisual), { ssr: false });

interface Approaches {
  slots: INavFwApproach[];
  homes: INavSafehome[];
}

const EMPTY: Approaches = { slots: [], homes: [] };
/** How far out an approach is drawn, in metres. */
const DRAWN_M = 350;
const M_PER_DEG = 111_320;

const read = async (protocol: DroneProtocol): Promise<Approaches> => {
  const inav = inavOf(protocol);
  const [slots, homes] = await Promise.all([inav.getFwApproach(), inav.downloadSafehomes()]);
  return { slots, homes };
};
const write = async (protocol: DroneProtocol, draft: Approaches, saved: Approaches) => {
  for (const [i, slot] of draft.slots.entries()) {
    if (JSON.stringify(slot) !== JSON.stringify(saved.slots[i])) accepted(await inavOf(protocol).setFwApproach(slot));
  }
};
const count = (draft: Approaches, saved: Approaches) => countRows(draft.slots, saved.slots);

/**
 * Where a landing on `heading` comes from. A negative heading may be flown one
 * way only; a positive one from either end, so it is drawn through.
 */
export function approachLine(home: LatLng, heading: number): LatLng[] {
  const from = (degrees: number): LatLng => {
    const rad = (degrees * Math.PI) / 180;
    return [
      home[0] + (DRAWN_M * Math.cos(rad)) / M_PER_DEG,
      home[1] + (DRAWN_M * Math.sin(rad)) / (M_PER_DEG * Math.cos((home[0] * Math.PI) / 180)),
    ];
  };
  const toward = Math.abs(heading);
  return heading < 0 ? [from(toward + 180), home] : [from(toward + 180), home, from(toward)];
}

export function FwApproachPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const [selected, setSelected] = useState(0);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Approaches>({ id: "inav-fw-approach", initial: EMPTY, read, write, count });
  const slot: INavFwApproach | undefined = draft.slots[selected];
  const before = saved.slots[selected];
  const change = (patch: Partial<INavFwApproach>) => setDraft((d) => ({ ...d, slots: replaceAt(d.slots, selected, patch) }));
  const name = (n: number) => (n < INAV_LIMITS.SAFEHOMES ? t("safehome", { n: n + 1 }) : t("landingWaypoint", { n: n - INAV_LIMITS.SAFEHOMES + 1 }));
  const homes = draft.homes.filter((h) => h.enabled && (h.lat !== 0 || h.lon !== 0));
  const lines = homes.flatMap((home): MapLine[] => {
    const own = draft.slots.find((s) => s.number === home.index);
    return own ? [own.landHeading1, own.landHeading2].flatMap((heading, i) =>
      (heading === 0 ? [] : [{ id: `${home.index}-${i}`, points: approachLine([home.lat, home.lon], heading), dashed: home.index !== slot?.number }])) : [];
  });
  const locked = page.loading;
  return (
    <FcPage
      id="inav-fw-approach"
      title={tPage("approach")}
      help={tPage("approachHelp")}
      visual={
        <MapVisual
          lines={lines}
          points={homes.map((h) => ({ id: String(h.index), at: [h.lat, h.lon], label: String(h.index + 1), selected: h.index === slot?.number, onSelect: () => setSelected(draft.slots.findIndex((s) => s.number === h.index)) }))}
        />
      }
      {...page}
    >
      <div className="grid gap-3 @min-[620px]:grid-cols-[14rem_minmax(0,1fr)]">
        <Card title={t("approaches")} state={!hasLoaded ? "loading" : draft.slots.length === 0 ? "empty" : "ready"} emptyText={t("noApproaches")} className="h-auto">
          {draft.slots.map((s, i) => (
            <button key={s.number} type="button" aria-pressed={i === selected} onClick={() => setSelected(i)}
              className={cn("flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs focus-ring", i === selected ? "bg-bg-tertiary text-text-primary" : "text-text-secondary hover:text-text-primary")}>
              {name(s.number)}
              <span className="ml-auto font-mono text-text-tertiary">{s.landHeading1 === 0 && s.landHeading2 === 0 ? "—" : [s.landHeading1, s.landHeading2].filter(Boolean).map((h) => `${Math.abs(h)}°`).join(" ")}</span>
            </button>
          ))}
        </Card>
        {slot && (
          <Card title={name(slot.number)} className="h-auto">
            <Row label={t("approachHeight")} changed={slot.approachAlt !== before?.approachAlt}><NumberCell label={t("approachHeight")} value={slot.approachAlt} scale={0.01} unit="m" disabled={locked} onChange={(approachAlt) => change({ approachAlt })} /></Row>
            <Row label={t("landingHeight")} help={t("landingHeightHelp")} changed={slot.landAlt !== before?.landAlt}><NumberCell label={t("landingHeight")} value={slot.landAlt} scale={0.01} unit="m" disabled={locked} onChange={(landAlt) => change({ landAlt })} /></Row>
            <Row label={t("turn")} changed={slot.approachDirection !== before?.approachDirection}><SelectCell label={t("turn")} value={slot.approachDirection} options={optionsFrom([t("left"), t("right")])} disabled={locked} onChange={(approachDirection) => change({ approachDirection })} /></Row>
            {(["landHeading1", "landHeading2"] as const).map((key, i) => (
              <Row key={key} label={t("landingHeading", { n: i + 1 })} help={t("landingHeadingHelp")} changed={slot[key] !== before?.[key]}>
                <NumberCell label={t("landingHeading", { n: i + 1 })} value={slot[key]} min={-360} max={360} unit="°" disabled={locked} onChange={(heading) => change({ [key]: heading })} />
              </Row>
            ))}
            <Row label={t("seaLevel")} help={t("seaLevelHelp")} changed={slot.isSeaLevelRef !== before?.isSeaLevelRef}><ToggleCell label={t("seaLevel")} checked={slot.isSeaLevelRef} disabled={locked} onChange={(isSeaLevelRef) => change({ isSeaLevelRef })} /></Row>
          </Card>
        )}
      </div>
    </FcPage>
  );
}
