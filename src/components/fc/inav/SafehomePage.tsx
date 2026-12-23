"use client";

/**
 * @module fc/inav/SafehomePage
 * @description iNav's safehomes: places nearer than the launch point the vehicle may
 * return to. Each is placed on the map or typed.
 * @license GPL-3.0-only
 */

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumberCell, TABLE, ToggleCell, asDegrees, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { changedSlots } from "@/components/fc/msp/changed-slots";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { inavSafehomeFields } from "@/components/fc/pages/inav-table-fields";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavSafehome } from "@/lib/protocol/types/inav";
import { cn } from "@/lib/utils";
import { useTelemetryStore } from "@/stores/telemetry-store";


const MapVisual = dynamic(() => import("@/components/fc/visuals/MapVisual").then((m) => m.MapVisual), { ssr: false });

const slots = (known: readonly INavSafehome[]): INavSafehome[] =>
  Array.from({ length: INAV_LIMITS.SAFEHOMES }, (_, index) => known.find((s) => s.index === index) ?? { index, enabled: false, lat: 0, lon: 0 });

interface Safehomes {
  homes: INavSafehome[];
  held: HeldSettings;
}
const EMPTY: Safehomes = { homes: slots([]), held: NO_SETTINGS };

const read = async (protocol: DroneProtocol): Promise<Safehomes> => ({
  homes: slots(await inavOf(protocol).downloadSafehomes()), held: await readHeld(protocol, inavSafehomeFields),
});
const count = (draft: Safehomes, saved: Safehomes) => countRows(draft.homes, saved.homes) + heldChanges(draft.held, saved.held);

export function SafehomePage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const [selected, setSelected] = useState(0);
  const fields = useHeldFields(inavSafehomeFields);
  const write = useCallback(async (protocol: DroneProtocol, draft: Safehomes, saved: Safehomes) => {
    await fields.write(protocol, draft.held, saved.held);
    const homes = changedSlots(draft.homes, saved.homes).map(({ rule }) => rule);
    if (homes.length > 0) accepted(await inavOf(protocol).uploadSafehomes(homes));
  }, [fields]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Safehomes>({
    id: "safehome", initial: EMPTY, read, write, count,
    problem: ({ homes, held }, before) => {
      const unplaced = homes.find((h) => h.enabled && h.lat === 0 && h.lon === 0);
      return unplaced ? t("safehomeUnplaced", { n: unplaced.index + 1 }) : fields.problem(held, before.held);
    },
  });
  const change = (index: number, patch: Partial<INavSafehome>) => setDraft((d) => ({ ...d, homes: replaceAt(d.homes, index, patch) }));
  const place = (index: number, lat: number, lon: number) => change(index, { lat, lon, enabled: true });
  const hasPlace = (h: INavSafehome) => h.lat !== 0 || h.lon !== 0;
  const fromVehicle = () => {
    const p = useTelemetryStore.getState().position.latest();
    if (p && (p.lat !== 0 || p.lon !== 0)) place(selected, p.lat, p.lon);
  };
  return (
    <FcPage
      id="safehome"
      title={tPage("safehome")}
      help={tPage("safehomeHelp")}
      visual={
        <MapVisual
          points={draft.homes.filter((h) => h.enabled && hasPlace(h)).map((h) => ({
            id: String(h.index), at: [h.lat, h.lon], label: String(h.index + 1), selected: h.index === selected,
            onSelect: () => setSelected(h.index), onMove: ([lat, lon]) => place(h.index, lat, lon),
          }))}
          onPress={hasLoaded ? ([lat, lon]) => place(selected, lat, lon) : undefined}
          hint={hasLoaded ? t("pressToPlace", { n: selected + 1 }) : undefined}
        />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        <Card
          title={t("safehomes")}
          state={hasLoaded ? "ready" : "loading"}
          className="h-auto"
          trailing={<Button variant="secondary" size="sm" icon={<LocateFixed size={13} />} disabled={page.loading} onClick={fromVehicle}>{t("useVehicle", { n: selected + 1 })}</Button>}
        >
          <table className={TABLE}>
            <thead><tr><th className="w-10">#</th><th className="w-14">{t("enabled")}</th><th>{t("latitude")}</th><th>{t("longitude")}</th></tr></thead>
            <tbody>
              {draft.homes.map((home) => (
                <tr key={home.index} onFocus={() => setSelected(home.index)}>
                  <td>
                    <button type="button" aria-pressed={home.index === selected} aria-label={t("selectSafehome", { n: home.index + 1 })} onClick={() => setSelected(home.index)}
                      className={cn("size-6 cursor-pointer rounded-full font-mono text-xs focus-ring", home.index === selected ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary")}>
                      {home.index + 1}
                    </button>
                  </td>
                  <td><ToggleCell label={t("useSafehome", { n: home.index + 1 })} checked={home.enabled} disabled={page.loading} onChange={(enabled) => change(home.index, { enabled })} /></td>
                  {(["lat", "lon"] as const).map((axis) => (
                    <td key={axis}>
                      <NumberCell label={`${t(axis === "lat" ? "latitude" : "longitude")} ${home.index + 1}`} value={home[axis]} integer={false} step={0.0001} format={asDegrees}
                        min={axis === "lat" ? -90 : -180} max={axis === "lat" ? 90 : 180} disabled={page.loading || !home.enabled}
                        onChange={(v) => change(home.index, { [axis]: v })} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {fields.cards(draft.held, saved.held, page.loading, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
      </div>
    </FcPage>
  );
}
