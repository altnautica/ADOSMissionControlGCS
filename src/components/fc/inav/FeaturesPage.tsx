"use client";

/**
 * @module fc/inav/FeaturesPage
 * @description The names iNav shows on its display, and the parts of it that
 * can be switched off: a switch per bit of its feature mask. Bits the page does not name are written back as they were.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { TextCell } from "@/components/fc/msp/TextCell";
import { Row } from "@/components/fc/workbench/controls";
import { FIELD_GRID, FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import type { DroneProtocol } from "@/lib/protocol/types";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import { inavSettings } from "./inav-setting-fields";
import { INAV_FEATURE_GROUPS, hasFeature, isOn } from "./inav-features";

const BITS = Array.from({ length: 32 }, (_, bit) => bit);

/** Text settings, and the characters the board keeps of each. */
const NAMES = ["name", "pilot_name"] as const;
const NAME_LENGTH = 16;

interface Features {
  mask: number;
  /** Null for one this release does not have. */
  names: Record<(typeof NAMES)[number], string | null>;
}
const EMPTY: Features = { mask: 0, names: { name: null, pilot_name: null } };

async function readName(protocol: DroneProtocol, name: string): Promise<string | null> {
  try {
    return String((await inavSettings(protocol).getSetting(name)).value);
  } catch (err) {
    if (isMspRefusal(err)) return null;
    throw err;
  }
}
const read = async (protocol: DroneProtocol): Promise<Features> => ({
  mask: await inavOf(protocol).getFeatures(),
  names: { name: await readName(protocol, "name"), pilot_name: await readName(protocol, "pilot_name") },
});
const switched = (draft: Features, saved: Features) => BITS.filter((bit) => isOn(draft.mask ^ saved.mask, bit)).length;
const renamed = (draft: Features, saved: Features) => NAMES.filter((name) => draft.names[name] !== saved.names[name]);
const count = (draft: Features, saved: Features) => switched(draft, saved) + renamed(draft, saved).length;

export function FeaturesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  // The board sets its features up when it starts.
  const write = useCallback(async (protocol: DroneProtocol, draft: Features, saved: Features) => {
    for (const name of renamed(draft, saved)) accepted(await inavSettings(protocol).setSetting(name, draft.names[name]!.trim()));
    if (switched(draft, saved) === 0) return;
    accepted(await inavOf(protocol).setFeatures(draft.mask));
    noteRestartNeeded(protocol, tPage("features"));
  }, [tPage]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Features>({ id: "inav-config", initial: EMPTY, read, write, count });
  return (
    <FcPage id="inav-config" title={tPage("features")} help={tPage("featuresHelp")} {...page}>
      <FcGroups count={INAV_FEATURE_GROUPS.length + 1}>
        <Card title={t("names")} help={t("namesHelp")} state={hasLoaded ? "ready" : "loading"} className="h-auto">
          {NAMES.map((name) => draft.names[name] !== null && (
            <Row key={name} label={t(name === "name" ? "craftName" : "pilotName")} changed={draft.names[name] !== saved.names[name]}>
              <TextCell label={t(name === "name" ? "craftName" : "pilotName")} value={draft.names[name]} length={NAME_LENGTH} disabled={page.loading}
                onChange={(text) => setDraft((d) => ({ ...d, names: { ...d.names, [name]: text } }))} />
            </Row>
          ))}
        </Card>
        {INAV_FEATURE_GROUPS.map(({ id, bits }) => (
          <Card key={id} title={t(`inavFeatures.${id}`)} state={hasLoaded ? "ready" : "loading"} className="h-auto">
            <div className={FIELD_GRID}>
              {bits.filter((bit) => hasFeature(vehicle, bit)).map((bit) => (
                <Toggle key={bit} label={t(`inavFeature.${bit}`)} checked={isOn(draft.mask, bit)} disabled={page.loading} className="min-h-9 justify-between"
                  onChange={() => setDraft((d) => ({ ...d, mask: (d.mask ^ (1 << bit)) >>> 0 }))} />
              ))}
            </div>
          </Card>
        ))}
      </FcGroups>
    </FcPage>
  );
}
