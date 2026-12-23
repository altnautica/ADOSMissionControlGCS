"use client";

/**
 * @module fc/msp/LedStripPage
 * @description The LED strip of Betaflight and iNav: where each LED sits, what it shows, the palette,
 * and the colours the modes use.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumberCell, Row, SelectCell, TABLE, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { FeatureOffNotice } from "@/components/fc/inav/FeatureOffNotice";
import { INAV_FEATURE } from "@/components/fc/inav/inav-features";
import { LedVisual } from "@/components/fc/visuals/LedVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { BfLedModeColor, HsvColor, StripLed } from "@/lib/protocol/types/betaflight";
import { cn } from "@/lib/utils";
import { BLANK_LED, LED_COLOR_COUNT, LED_DIRECTIONS, LED_VOCABULARY, hsvToHex, stripLength } from "./led-strip";

interface Strip {
  /** Every slot; the strip ends at the first empty one. */
  leds: StripLed[];
  palette: HsvColor[];
  modes: BfLedModeColor[];
}

const EMPTY: Strip = { leds: [], palette: [], modes: [] };
const GRID = 16;

const read = async (protocol: DroneProtocol): Promise<Strip> => {
  const msp = mspOf(protocol);
  return { leds: await msp.getLedStripConfig(), palette: await msp.getLedColors(), modes: await msp.getLedStripModeColors() };
};
const write = async (protocol: DroneProtocol, draft: Strip, saved: Strip) => {
  const msp = mspOf(protocol);
  const leds = draft.leds.flatMap((led, index) => (countRows([led], [saved.leds[index]]) > 0 ? [{ index, led }] : []));
  if (leds.length > 0) accepted(await msp.setLedStripConfig(leds));
  if (countRows(draft.palette, saved.palette) > 0) accepted(await msp.setLedColors(draft.palette));
  const modes = draft.modes.filter((m) => saved.modes.find((s) => s.mode === m.mode && s.fun === m.fun)?.color !== m.color);
  if (modes.length > 0) accepted(await msp.setLedStripModeColors(modes));
};
const count = (draft: Strip, saved: Strip) => countRows(draft.leds, saved.leds) + countRows(draft.palette, saved.palette) + countRows(draft.modes, saved.modes);

export function LedStripPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { functions, overlays, modes: modeNames, specials, auxMode } = LED_VOCABULARY[useVehicle().firmware === "inav" ? "inav" : "betaflight"];
  const [picked, setPicked] = useState(0);
  const { draft, setDraft, hasLoaded, page } = useDraftPage<Strip>({ id: "led", initial: EMPTY, read, write, count });
  const { leds, palette, modes } = draft;
  const length = stripLength(leds);
  const selected = length > 0 ? Math.min(picked, length - 1) : null;
  const led = selected === null ? undefined : leds[selected];
  const locked = page.loading;
  const change = (index: number, patch: Partial<StripLed>) => setDraft((d) => ({ ...d, leds: replaceAt(d.leds, index, patch) }));
  const css = (index: number) => (palette[index] ? hsvToHex(palette[index]) : "transparent");
  const colors = Array.from({ length: LED_COLOR_COUNT }, (_, i) => ({ value: String(i), label: t("colorN", { n: i }) }));
  /** The table has no room for more than the number; the swatch beside it shows the color. */
  const colorNumbers = colors.map(({ value }) => ({ value, label: value }));
  const modeColor = (mode: number, fun: number) => modes.find((m) => m.mode === mode && m.fun === fun)?.color;
  const setModeColor = (mode: number, fun: number, color: number) =>
    setDraft((d) => ({ ...d, modes: d.modes.map((m) => (m.mode === mode && m.fun === fun ? { ...m, color } : m)) }));

  const add = () => {
    const used = new Set(leds.slice(0, length).map((l) => l.y * GRID + l.x));
    // Not the first cell: an LED there with nothing set reads as the end of the strip.
    const cell = Array.from({ length: GRID * GRID - 1 }, (_, i) => i + 1).find((i) => !used.has(i)) ?? 1;
    change(length, { ...BLANK_LED, x: cell % GRID, y: Math.floor(cell / GRID), color: 1 });
    setPicked(length);
  };
  const flags = (label: string, names: readonly string[], key: "directions" | "overlays") => led && selected !== null && (
    <div className="py-1">
      <span className="text-ui text-text-secondary">{label}</span>
      <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {names.map((name, bit) => {
          const on = (led[key] & (1 << bit)) !== 0;
          return (
            <button key={name} type="button" aria-pressed={on} disabled={locked} onClick={() => change(selected, { [key]: led[key] ^ (1 << bit) })}
              className={cn("min-h-7 cursor-pointer rounded-md px-2 text-xs focus-ring disabled:opacity-50", on ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:text-text-primary")}>
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
  const colorCell = (label: string, mode: number, fun: number, options = colors) => {
    const value = modeColor(mode, fun);
    if (value === undefined) return <span className="text-xs text-text-tertiary">—</span>;
    return (
      <span className="flex w-full items-center gap-1.5">
        <span className="size-3.5 shrink-0 rounded-xs border border-border-strong" style={{ backgroundColor: css(value) }} />
        <SelectCell className="min-w-14" label={label} value={value} options={options} disabled={locked} onChange={(v) => setModeColor(mode, fun, v)} />
      </span>
    );
  };
  const auxChannel = auxMode === undefined ? undefined : modeColor(auxMode, 0);
  const modeColors = modes.length > 0 && (
    <Card title={t("modeColors")} help={t("modeColorsHelp")} className="h-auto">
      <div className="overflow-x-auto">
        <table className={TABLE}>
          <thead><tr><th />{LED_DIRECTIONS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {modeNames.map((name, mode) => (
              <tr key={name}>
                <td className="whitespace-nowrap text-text-secondary">{name}</td>
                {LED_DIRECTIONS.map((d, fun) => <td key={d}>{colorCell(`${name} ${d}`, mode, fun, colorNumbers)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
  return (
    <FcPage
      id="led"
      title={tPage("led")}
      help={tPage("ledHelp")}
      visual={
        <LedVisual leds={leds.slice(0, length).map((l) => ({ x: l.x, y: l.y, color: css(l.color) }))} selected={selected} onSelect={setPicked}
          onMove={locked ? undefined : (index, x, y) => change(index, { x, y })} />
      }
      below={modeColors || undefined}
      {...page}
    >
      <div className="flex flex-col gap-3">
        <FeatureOffNotice bit={INAV_FEATURE.LED_STRIP} />
        <Card
          title={led ? t("ledN", { n: selected! }) : t("leds")}
          state={!hasLoaded ? "loading" : led ? "ready" : "empty"}
          emptyText={t("noLeds")}
          className="h-auto"
          trailing={
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-xs text-text-tertiary">{t("used", { used: length, max: leds.length })}</span>
              <Button variant="secondary" size="icon" aria-label={t("removeLed")} title={t("removeLed")} disabled={locked || length === 0} onClick={() => change(length - 1, BLANK_LED)}><Minus size={13} /></Button>
              <Button variant="secondary" size="icon" aria-label={t("addLed")} title={t("addLed")} disabled={locked || !hasLoaded || length >= leds.length} onClick={add}><Plus size={13} /></Button>
            </div>
          }
        >
          {led && selected !== null && (
            <>
              <Row label={t("position")}>
                {(["x", "y"] as const).map((axis) => (
                  <NumberCell key={axis} label={t(axis === "x" ? "ledColumn" : "ledRow", { n: selected })} value={led[axis]} min={0} max={GRID - 1} disabled={locked} onChange={(v) => change(selected, { [axis]: v })} />
                ))}
              </Row>
              <Row label={t("shows")}><SelectCell label={t("shows")} value={led.fn} options={optionsFrom(functions)} disabled={locked} onChange={(fn) => change(selected, { fn })} /></Row>
              <Row label={t("color")}>
                <span className="size-4 shrink-0 rounded-xs border border-border-strong" style={{ backgroundColor: css(led.color) }} />
                <SelectCell label={t("color")} value={led.color} options={colors} disabled={locked} onChange={(color) => change(selected, { color })} />
              </Row>
              {flags(t("faces"), LED_DIRECTIONS, "directions")}
              {flags(t("effects"), overlays, "overlays")}
            </>
          )}
        </Card>
        {palette.length > 0 && (
          <Card title={t("palette")} help={t("paletteHelp")} className="h-auto">
            <p className="pb-1 text-2xs text-text-tertiary">{t("paletteColumns")}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-x-6">
              {palette.map((color, i) => (
                <div key={i} className="flex min-h-9 items-center gap-1.5">
                  <span className="w-5 shrink-0 text-right font-mono text-2xs text-text-tertiary">{i}</span>
                  <span className="size-6 shrink-0 rounded-md border border-border-strong" style={{ backgroundColor: hsvToHex(color) }} />
                  {([["h", "hueOf", 359], ["s", "saturationOf", 255], ["v", "brightnessOf", 255]] as const).map(([key, label, max]) => (
                    <NumberCell key={key} label={t(label, { n: i })} value={color[key]} min={0} max={max} disabled={locked}
                      onChange={(v) => setDraft((d) => ({ ...d, palette: replaceAt(d.palette, i, { [key]: v }) }))} />
                  ))}
                </div>
              ))}
            </div>
          </Card>
        )}
        {modes.length > 0 && (
          <FcGroups count={1}>
            <Card title={t("specialColors")} className="h-auto">
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-8">
                {specials.map((name, i) => <Row key={name} label={name}>{colorCell(name, modeNames.length, i)}</Row>)}
                {auxMode !== undefined && auxChannel !== undefined && (
                  <Row label={t("ledAux")} help={t("ledAuxHelp")}>
                    <NumberCell label={t("ledAux")} value={auxChannel} min={0} max={17} disabled={locked} onChange={(v) => setModeColor(auxMode, 0, v)} />
                  </Row>
                )}
              </div>
            </Card>
          </FcGroups>
        )}
      </div>
    </FcPage>
  );
}
