"use client";

/**
 * @module fc/inav/OsdLayouts
 * @description Where the elements stand in each of iNav's display layouts. The
 * layouts are a table of their own, so they are saved from here and not with
 * the settings above.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Toggle } from "@/components/ui/toggle";
import { OsdGrid } from "@/components/fc/osd/OsdGrid";
import { NumberCell, Row } from "@/components/fc/workbench/controls";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { accepted, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavOsdLayoutItem } from "@/lib/protocol/types/inav";
import { cn } from "@/lib/utils";
import { FeatureOffNotice } from "./FeatureOffNotice";
import { INAV_FEATURE } from "./inav-features";
import { cellOf, isShown, movedTo, osdCanvas, osdElement, toggled } from "./inav-osd-elements";

const EMPTY: number[][] = [];

const read = async (protocol: DroneProtocol): Promise<number[][]> => {
  try {
    return await inavOf(protocol).getOsdLayouts();
  } catch (err) {
    // A build without a display refuses the question.
    if (isMspRefusal(err)) return EMPTY;
    throw err;
  }
};
const changes = (draft: number[][], saved: number[][]): INavOsdLayoutItem[] =>
  draft.flatMap((items, layout) => items.flatMap((position, item) => (position === saved[layout]?.[item] ? [] : [{ layout, item, position }])));
const write = async (protocol: DroneProtocol, draft: number[][], saved: number[][]) => accepted(await inavOf(protocol).setOsdLayoutItems(changes(draft, saved)));
const count = (draft: number[][], saved: number[][]) => changes(draft, saved).length;

export function OsdLayouts({ values }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const tBench = useTranslations("fcWorkbench");
  const tBar = useTranslations("ui.changeBar");
  const { draft, setDraft, hasLoaded, page } = useDraftPage<number[][]>({ id: "inav-osd-layouts", initial: EMPTY, read, write, count });
  const [layout, setLayout] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const [cols, rows] = osdCanvas(values.get("osd_video_system"));
  const positions = draft[layout] ?? [];
  const elements = positions.map((position, id) => ({ ...osdElement(id), position, ...cellOf(position) }));
  const shown = useMemo(() => {
    const query = filter.toLowerCase();
    return (id: number) => osdElement(id).name.toLowerCase().includes(query);
  }, [filter]);
  const { loading: locked, changes: bar } = page;
  const change = (id: number, next: (position: number) => number) =>
    setDraft((d) => d.map((items, l) => (l === layout ? items.map((position, i) => (i === id ? next(position) : position)) : items)));
  const chosen = selected === null ? undefined : elements[selected];
  return (
    <>
      <FeatureOffNotice bit={INAV_FEATURE.OSD} />
      <Card
        title={t("osdLayouts")}
        help={t("osdLayoutsHelp")}
        state={!hasLoaded && !page.error ? "loading" : draft.length === 0 && !page.error ? "empty" : "ready"}
        emptyText={t("osdLayoutsNone")}
        className="h-auto"
        trailing={bar.count > 0 && (
          <div className="flex items-center gap-2">
            {bar.blocked && <span className="text-xs text-status-error">{bar.blocked}</span>}
            <Button variant="secondary" size="sm" disabled={bar.saving} onClick={bar.discard}>{tBar("discard")}</Button>
            <Button size="sm" loading={bar.saving} disabled={bar.blocked !== undefined} onClick={bar.save}>{t("saveLayouts", { count: bar.count })}</Button>
          </div>
        )}
      >
        {page.error && (
          <div role="alert" className="flex items-center gap-2 text-xs text-status-error">
            <span className="mr-auto min-w-0 break-words">{page.error}</span>
            <Button variant="secondary" size="sm" disabled={locked} onClick={page.onRefresh}>{tBench("retry")}</Button>
          </div>
        )}
        {draft.length > 0 && (
          <div className="flex flex-col gap-3">
            <SegmentedControl ariaLabel={t("osdLayoutPick")} value={String(layout)} onChange={(v) => setLayout(Number(v))}
              options={draft.map((_, i) => ({ value: String(i), label: t(i === 0 ? "osdLayoutMain" : "osdLayoutN", { n: i }) }))} />
            <div className="h-72">
              <OsdGrid elements={elements.filter((el) => isShown(el.position))} cols={cols} rows={rows} selected={selected} onSelect={setSelected}
                onMove={locked ? undefined : (id, x, y) => change(id, (position) => movedTo(position, x, y))} />
            </div>
            {/* Always there: a row that comes with the choice would move the switch away under the press. */}
            {!chosen ? <Row label={t("osdPickElement")}>{null}</Row> : (
              <Row label={chosen.name}>
                <NumberCell label={t("columnOf", { name: chosen.name })} value={chosen.x} min={0} max={cols - 1} disabled={locked} onChange={(x) => change(chosen.id, (p) => movedTo(p, x, chosen.y))} />
                <NumberCell label={t("rowOf", { name: chosen.name })} value={chosen.y} min={0} max={rows - 1} disabled={locked} onChange={(y) => change(chosen.id, (p) => movedTo(p, chosen.x, y))} />
              </Row>
            )}
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("filter")} aria-label={t("filter")} />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-x-6">
              {elements.filter((el) => shown(el.id)).map((el) => (
                <div key={el.id} className={cn("rounded-md px-1", el.id === selected && "bg-bg-tertiary")} onFocus={() => setSelected(el.id)}>
                  <Toggle label={el.name} checked={isShown(el.position)} disabled={locked} className="min-h-8 justify-between" onChange={() => change(el.id, toggled)} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
