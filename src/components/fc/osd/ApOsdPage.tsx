"use client";

/**
 * @module fc/osd/ApOsdPage
 * @description ArduPilot's on-screen display: up to four screens of elements
 * placed on the character grid, how the screens are switched and when a
 * reading flashes. Each screen reads its own parameters, so opening the page
 * does not ask for all four.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardPaste, Copy, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { NumberCell, Row } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage, FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { FieldRow } from "@/components/fc/workbench/FieldRow";
import type { FcFieldSpec } from "@/components/fc/workbench/page-spec";
import { usePageFields } from "@/components/fc/workbench/use-page-fields";
import { useParamPage } from "@/components/fc/workbench/use-param-page";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { AP_OSD_ELEMENTS, OSD_LAYOUTS, OSD_SCREENS, elementName, elementParams, screenElements, type Placed } from "./ap-osd-elements";
import { OsdGrid } from "./OsdGrid";
import { useOsdReadings } from "./use-osd-readings";

/** Characters across and down, by OSDn_TXT_RES; the MAX7456 draws the first, and fewer rows on NTSC. */
const TEXT_GRIDS = [[30, 16], [50, 18], [60, 22]] as const;
const NTSC_ROWS = 13;
type Video = "PAL" | "NTSC";
/** OSD_TYPE values that draw over an analog picture. */
const ANALOG = [1, 4];

const DISPLAY: readonly FcFieldSpec[] = [
  { param: "OSD_TYPE", label: "osdType" },
  { param: "OSD_TYPE2", label: "osdType2" },
  { param: "OSD_UNITS", label: "osdUnits" },
  { param: "OSD_FONT", label: "osdFont" },
  { param: "OSD_MSG_TIME", label: "osdMessageTime" },
  { param: "OSD_OPTIONS", label: "options" },
  { param: "OSD_H_OFFSET", label: "osdShiftAcross" },
  { param: "OSD_V_OFFSET", label: "osdShiftDown" },
];
const SWITCHING: readonly FcFieldSpec[] = [
  { param: "OSD_CHAN", label: "osdSwitchChannel" },
  { param: "OSD_SW_METHOD", label: "osdSwitchMethod" },
  { param: "OSD_ARM_SCR", label: "osdScreenArmed" },
  { param: "OSD_DSARM_SCR", label: "osdScreenDisarmed" },
  { param: "OSD_FS_SCR", label: "osdScreenFailsafe" },
];
const WARNINGS: readonly FcFieldSpec[] = [
  { param: "OSD_W_BATVOLT", label: "osdWarnBattery" },
  { param: "OSD_W_RESTVOLT", label: "osdWarnResting" },
  { param: "OSD_W_AVGCELLV", label: "osdWarnCell" },
  { param: "OSD_W_ACRVOLT", label: "osdWarnCellResting" },
  { param: "OSD_W_RSSI", label: "osdWarnRssi" },
  { param: "OSD_W_LQ", label: "osdWarnQuality" },
  { param: "OSD_W_SNR", label: "osdWarnNoise" },
  { param: "OSD_W_NSAT", label: "osdWarnSatellites" },
  { param: "OSD_W_TERR", label: "osdWarnTerrain" },
];
const perScreen = (screen: number): FcFieldSpec[] => [
  { param: `OSD${screen}_ENABLE`, label: "enabled" },
  { param: `OSD${screen}_TXT_RES`, label: "osdTextSize" },
  { param: `OSD${screen}_FONT`, label: "osdFont" },
  { param: `OSD${screen}_CHAN_MIN`, label: "osdPulseFrom" },
  { param: `OSD${screen}_CHAN_MAX`, label: "osdPulseTo" },
  { param: `OSD${screen}_ESC_IDX`, label: "osdEsc" },
];

export function ApOsdPage() {
  const [screen, setScreen] = useState(1);
  const [copied, setCopied] = useState<readonly Placed[] | null>(null);
  return (
    <Screen
      key={screen}
      screen={screen}
      onScreen={(next) => guardLeave(() => setScreen(next))}
      copied={copied}
      onCopy={setCopied}
    />
  );
}

function Screen({ screen, onScreen, copied, onCopy }: {
  screen: number;
  onScreen: (screen: number) => void;
  copied: readonly Placed[] | null;
  onCopy: (elements: readonly Placed[]) => void;
}) {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const tGroup = useTranslations("fcGroups");
  const { toast } = useToast();
  const metadata = useParamMetadataMap();
  const { values: known } = useVehicleParams();
  const nameKey = known ? [...known.keys()].filter((name) => name.startsWith("OSD")).join() : null;

  const ids = useMemo(() => screenElements(screen, nameKey === null ? null : nameKey.split(",")), [screen, nameKey]);
  const settings = useMemo(() => {
    const has = nameKey === null ? null : new Set(nameKey.split(","));
    return {
      screen: perScreen(screen).filter((f) => !has || has.has(f.param)),
      display: DISPLAY.filter((f) => !has || has.has(f.param)),
      switching: SWITCHING.filter((f) => !has || has.has(f.param)),
      warnings: WARNINGS.filter((f) => !has || has.has(f.param)),
    };
  }, [screen, nameKey]);
  const wanted = useMemo(() => [
    ...Object.values(settings).flat().map((f) => f.param),
    ...ids.flatMap((id) => Object.values(elementParams(screen, id))),
  ], [settings, ids, screen]);

  const model = useParamPage({ pageId: `osd-${screen}`, params: wanted, known, metadata });
  const describe = usePageFields(metadata);
  const { values } = model;

  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [video, setVideo] = useState<Video>("PAL");
  const analog = ANALOG.includes(values.get("OSD_TYPE") ?? ANALOG[0]);
  const [cols, tall] = TEXT_GRIDS[analog ? 0 : (values.get(`OSD${screen}_TXT_RES`) ?? 0)] ?? TEXT_GRIDS[0];
  const rows = analog && video === "NTSC" ? NTSC_ROWS : tall;

  const elements = ids.flatMap((id): Placed[] => {
    const at = elementParams(screen, id);
    const on = values.get(at.en);
    return on === undefined ? [] : [{ id, on: on === 1, x: values.get(at.x) ?? 0, y: values.get(at.y) ?? 0 }];
  });
  const place = (id: string, next: Partial<Omit<Placed, "id">>) => {
    const at = elementParams(screen, id);
    if (next.on !== undefined && values.has(at.en)) model.set(at.en, next.on ? 1 : 0);
    if (next.x !== undefined && values.has(at.x)) model.set(at.x, Math.min(cols - 1, Math.max(0, next.x)));
    if (next.y !== undefined && values.has(at.y)) model.set(at.y, Math.min(rows - 1, Math.max(0, next.y)));
  };
  const takeLayout = (name: keyof typeof OSD_LAYOUTS) => {
    for (const { id } of elements) {
      const [x, y] = OSD_LAYOUTS[name][id] ?? [];
      place(id, { on: x !== undefined, x, y });
    }
  };

  const onScreenNow = elements.filter((el) => el.on);
  const chosen = elements.find((el) => el.id === selected);
  const query = filter.trim().toLowerCase();
  const listed = elements.filter((el) => elementName(el.id).toLowerCase().includes(query));
  const pending = !model.hasLoaded && !model.error;
  const none = !pending && elements.length === 0;

  const fieldOf = (spec: FcFieldSpec) => describe(spec, values.get(spec.param));
  const card = (id: string, title: string, fields: readonly FcFieldSpec[], help?: string) => {
    const shown = fields.filter((f) => values.has(f.param) || pending || model.isUnread(f.param));
    return shown.length === 0 ? null : (
      <Card key={id} title={title} help={help} className="h-auto">
        <div className={FIELD_GRID}>{shown.map((f) => <FieldRow key={f.param} field={fieldOf(f)} model={model} />)}</div>
      </Card>
    );
  };
  const cards = [
    card("display", tGroup("osdDisplay"), settings.display),
    card("switching", tGroup("osdSwitching"), settings.switching, tGroup("osdSwitchingHelp")),
    card("warnings", tGroup("osdAlarms"), settings.warnings, tGroup("osdAlarmsHelp")),
  ].filter((c) => c !== null);

  /** A changed name as Review shows it: "Altitude, column". */
  const itemOf = (param: string) => {
    const id = ids.find((name) => param.startsWith(`OSD${screen}_${name}_`) && /_(EN|X|Y)$/.test(param.slice(`OSD${screen}_${name}`.length)));
    const spec = Object.values(settings).flat().find((f) => f.param === param);
    const field = fieldOf(spec ?? { param });
    const before = model.previous(param);
    const part = param.endsWith("_X") ? t("column") : param.endsWith("_Y") ? t("row") : t("visible");
    return {
      id: param,
      label: id ? `${elementName(id)}, ${part}` : field.label,
      before: before === undefined ? "—" : field.format(before),
      after: field.format(values.get(param)!),
    };
  };

  return (
    <FcPage
      id="osd"
      title={tPage("osd")}
      help={tPage("apOsdHelp")}
      loading={model.loading}
      error={model.error}
      onRefresh={model.refresh}
      actions={
        <>
          <span className="text-xs text-text-tertiary">{t("osdScreen")}</span>
          <SegmentedControl
            ariaLabel={t("osdScreen")}
            value={String(screen)}
            options={OSD_SCREENS.map((n) => ({ value: String(n), label: String(n), title: t("osdScreenN", { n }) }))}
            onChange={(n) => onScreen(Number(n))}
          />
        </>
      }
      visual={<ScreenPicture elements={onScreenNow} cols={cols} rows={rows} selected={selected} onSelect={setSelected} onMove={(id, x, y) => place(id, { x, y })} />}
      changes={{
        count: model.dirty.size, items: [...model.dirty].map(itemOf), save: model.save, discard: model.discard, saving: model.saving,
      }}
    >
      <div className="flex flex-col gap-3">
        {none ? (
          <Card title={t("osdScreenN", { n: screen })} state="empty" emptyText={t("osdNone")} className="h-auto" />
        ) : (
          <>
            {card("screen", t("osdScreenN", { n: screen }), settings.screen)}
            <Card
              title={t("elements")}
              state={pending ? "loading" : "ready"}
              className="h-auto"
              trailing={
                <label className="flex h-7 items-center gap-1.5 rounded-md border border-border-default bg-bg-tertiary px-2 focus-within:border-accent-primary">
                  <Search size={12} className="text-text-tertiary" aria-hidden />
                  <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("filter")} aria-label={t("filter")} className="w-28 bg-transparent text-xs text-text-primary outline-none" />
                </label>
              }
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {(Object.keys(OSD_LAYOUTS) as (keyof typeof OSD_LAYOUTS)[]).map((name) => (
                  <Button key={name} variant="secondary" size="sm" onClick={() => takeLayout(name)}>{t(`osdLayout.${name}`)}</Button>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Copy size={13} aria-hidden />}
                  onClick={() => {
                    onCopy(elements);
                    toast(t("osdCopied", { n: screen }), "info");
                  }}
                >
                  {t("osdCopy")}
                </Button>
                <Button variant="ghost" size="sm" icon={<ClipboardPaste size={13} aria-hidden />} disabled={!copied} onClick={() => copied?.forEach((el) => place(el.id, el))}>
                  {t("osdPaste")}
                </Button>
                {analog && (
                  <div className="ml-auto">
                    <SegmentedControl ariaLabel={t("videoSystem")} value={video} options={[{ value: "PAL", label: "PAL" }, { value: "NTSC", label: "NTSC" }]} onChange={setVideo} />
                  </div>
                )}
              </div>
              {chosen && (
                <Row label={elementName(chosen.id)}>
                  <NumberCell label={t("columnOf", { name: elementName(chosen.id) })} value={chosen.x} min={0} max={cols - 1} onChange={(x) => place(chosen.id, { x })} />
                  <NumberCell label={t("rowOf", { name: elementName(chosen.id) })} value={chosen.y} min={0} max={rows - 1} onChange={(y) => place(chosen.id, { y })} />
                </Row>
              )}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-x-6">
                {listed.map((el) => (
                  <div key={el.id} data-param={elementParams(screen, el.id).en} className={cn("rounded-md px-1", el.id === selected && "bg-bg-tertiary")} onFocus={() => setSelected(el.id)}>
                    <Toggle label={elementName(el.id)} checked={el.on} className="min-h-8 justify-between" onChange={(on) => place(el.id, { on })} />
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
        <FcGroups count={cards.length}>{cards}</FcGroups>
      </div>
    </FcPage>
  );
}

/** The picture alone follows telemetry, so the settings beside it do not render with every sample. */
function ScreenPicture({ elements, cols, rows, selected, onSelect, onMove }: {
  elements: readonly Placed[];
  cols: number;
  rows: number;
  selected: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
}) {
  const readings = useOsdReadings();
  return (
    <OsdGrid
      elements={elements.map(({ id, x, y }) => ({ id, name: elementName(id), text: readings[id] ?? AP_OSD_ELEMENTS[id]?.[1] ?? id, x, y }))}
      cols={cols}
      rows={rows}
      selected={selected}
      onSelect={onSelect}
      onMove={onMove}
    />
  );
}
