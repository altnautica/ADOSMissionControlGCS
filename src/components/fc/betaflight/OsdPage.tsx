"use client";

/**
 * @module fc/betaflight/OsdPage
 * @description Betaflight's on-screen display: elements placed on the character grid of
 * the video system, and which of the OSD profiles show each.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { NumberCell, Row } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { OsdFontUpload } from "@/components/fc/osd/OsdFontUpload";
import { OsdGrid } from "@/components/fc/osd/OsdGrid";
import type { DroneProtocol, MspOsdConfig } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import {
  OSD_PROFILE_COUNT, VIDEO_COLS, VIDEO_ROWS, VIDEO_SYSTEM_CODES, VIDEO_SYSTEM_OPTIONS, decodePosition, encodePosition, isVisibleInProfile,
  videoSystemFromCode, type BfOsdElement, type VideoSystem,
} from "./osd-elements";


interface Osd {
  elements: BfOsdElement[];
  video: VideoSystem;
  /** As read: what the page does not edit is written back unchanged. */
  config: MspOsdConfig | null;
  /** The canvas the board draws on; null on firmware that does not say. */
  canvas: { cols: number; rows: number } | null;
}

const EMPTY: Osd = { elements: [], video: "AUTO", config: null, canvas: null };

const read = async (protocol: DroneProtocol): Promise<Osd> => {
  const msp = mspOf(protocol);
  const config = await msp.getOsdConfig();
  const canvas = await msp.getOsdCanvas();
  return {
    // Positions arrive in `osd_items_e` order: the index is the element.
    elements: config.items.map((item, id) => decodePosition(item.position, id)),
    video: videoSystemFromCode(config.videoSystem),
    config,
    canvas,
  };
};
const write = async (protocol: DroneProtocol, draft: Osd, saved: Osd) => {
  const items = draft.elements
    .filter((el, i) => encodePosition(el) !== encodePosition(saved.elements[i]))
    .map((el) => ({ index: el.id, position: encodePosition(el) }));
  const fc = saved.config;
  const general = fc && draft.video !== saved.video
    ? {
        videoSystem: VIDEO_SYSTEM_CODES[draft.video], units: fc.units, rssiAlarm: fc.rssiAlarm, capacityWarning: fc.capacityWarning,
        altAlarm: fc.altAlarm, enabledWarnings: fc.enabledWarnings,
      }
    : undefined;
  accepted(await mspOf(protocol).writeOsdLayout(items, general));
};
const count = (draft: Osd, saved: Osd) => countRows(draft.elements, saved.elements) + (draft.video === saved.video ? 0 : 1);

export function OsdPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Osd>({ id: "osd", initial: EMPTY, read, write, count });
  const { elements, video, config } = draft;
  const profiles = Math.min(OSD_PROFILE_COUNT, config?.osdProfileCount ?? 1);
  const [picked, setPicked] = useState<number | null>(null);
  const profile = Math.min(picked ?? config?.osdProfileIndex ?? 1, profiles) || 1;
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const locked = page.loading;
  const change = (id: number, patch: Partial<BfOsdElement>) =>
    setDraft((d) => ({ ...d, elements: d.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)) }));
  // The board's canvas is that of the video system it runs now; another one brings its usual size.
  const { cols, rows } = draft.canvas && video === saved.video ? draft.canvas : { cols: VIDEO_COLS[video], rows: VIDEO_ROWS[video] };
  const chosen = elements.find((el) => el.id === selected);
  const shown = useMemo(() => {
    const query = filter.toLowerCase();
    return elements.filter((el) => el.name.toLowerCase().includes(query));
  }, [elements, filter]);
  return (
    <FcPage
      id="osd"
      title={tPage("osd")}
      help={tPage("bfOsdHelp")}
      actions={<OsdFontUpload />}
      visual={
        <OsdGrid
          elements={elements.filter((el) => isVisibleInProfile(el, profile)).map((el) => ({ ...el, text: el.shortLabel }))}
          cols={cols}
          rows={rows}
          selected={selected}
          onSelect={setSelected}
          onMove={locked ? undefined : (id, x, y) => change(id, { x, y })}
        />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        <Card title={t("osdPicture")} state={hasLoaded ? "ready" : "loading"} className="h-auto">
          <Row label={t("videoSystem")}>
            <Select compact ariaLabel={t("videoSystem")} options={VIDEO_SYSTEM_OPTIONS} value={video} disabled={locked} onChange={(v) => setDraft((d) => ({ ...d, video: v as VideoSystem }))} />
          </Row>
          {profiles > 1 && (
            <Row label={t("osdProfile")} help={t("osdProfileHelp")}>
              {Array.from({ length: profiles }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" aria-pressed={n === profile} onClick={() => setPicked(n)}
                  className={cn("size-7 cursor-pointer rounded-md font-mono text-xs focus-ring", n === profile ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:text-text-primary")}>
                  {n}
                </button>
              ))}
            </Row>
          )}
          {/* Always there: a row that comes with the choice would move the switch away under the press. */}
          {!chosen ? <Row label={t("osdPickElement")}>{null}</Row> : (
            <Row label={chosen.name}>
              <NumberCell label={t("columnOf", { name: chosen.name })} value={chosen.x} min={0} max={cols - 1} disabled={locked} onChange={(x) => change(chosen.id, { x })} />
              <NumberCell label={t("rowOf", { name: chosen.name })} value={chosen.y} min={0} max={rows - 1} disabled={locked} onChange={(y) => change(chosen.id, { y })} />
            </Row>
          )}
        </Card>
        <Card
          title={t("elements")}
          state={!hasLoaded ? "loading" : "ready"}
          className="h-auto"
          trailing={
            <label className="flex h-7 items-center gap-1.5 rounded-md border border-border-default bg-bg-tertiary px-2 focus-within:border-accent-primary">
              <Search size={12} className="text-text-tertiary" aria-hidden />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("filter")} aria-label={t("filter")} className="w-28 bg-transparent text-xs text-text-primary outline-none" />
            </label>
          }
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-x-6">
            {shown.map((el) => (
              <div key={el.id} className={cn("rounded-md px-1", el.id === selected && "bg-bg-tertiary")} onFocus={() => setSelected(el.id)}>
                <Toggle label={el.name} checked={isVisibleInProfile(el, profile)} disabled={locked} className="min-h-8 justify-between"
                  onChange={() => {
                    setSelected(el.id);
                    change(el.id, { profiles: el.profiles ^ (1 << (profile - 1)) });
                  }} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </FcPage>
  );
}
