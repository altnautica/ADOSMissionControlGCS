"use client";

/**
 * @module fc/inav/CustomOsdPage
 * @description iNav's custom on-screen elements: the text of each, what else it shows,
 * and when it is visible.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumberCell, SelectCell, TABLE, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { OsdPicture } from "@/components/fc/visuals/OsdVisual";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavCustomOsdElement, INavCustomOsdElementsInfo } from "@/lib/protocol/types/inav";


interface Elements {
  info: INavCustomOsdElementsInfo;
  elements: INavCustomOsdElement[];
}

const EMPTY: Elements = { info: { maxElements: 0, textLength: 0, partCount: 0 }, elements: [] };

/** `osdCustomElementType_e`. */
const PART = { NONE: 0, TEXT: 1 } as const;
const DECIMALS = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1"];
const DIGITS = [1, 2, 3, 4, 5];
const PART_TYPES: readonly string[] = [
  "Nothing", "Text", "Icon", "Icon from variable", "Icon from condition",
  ...DIGITS.map((n) => `Variable, ${n} digits`), ...DECIMALS.map((d) => `Variable, ${d}`),
  ...DIGITS.map((n) => `Condition, ${n} digits`), ...DECIMALS.map((d) => `Condition, ${d}`),
];
const PART_OPTIONS = optionsFrom(PART_TYPES);
/** The picture's grid: one element a row. */
const COLS = 26;

/** A text shows only through a text part; the first free one carries it. */
export function withText(element: INavCustomOsdElement, text: string): INavCustomOsdElement {
  const shown = element.parts.some((p) => p.type === PART.TEXT);
  const free = element.parts.findIndex((p) => p.type === PART.NONE);
  const parts = text && !shown && free >= 0 ? replaceAt(element.parts, free, { type: PART.TEXT, value: 0 }) : element.parts;
  return { ...element, text, parts };
}

/** What a part draws: its text, or a stand-in as wide as the reading. */
const sample = (element: INavCustomOsdElement) =>
  element.parts.map((part) => {
    if (part.type === PART.TEXT) return element.text;
    const digits = PART_TYPES[part.type]?.match(/, (\d)(?:\.(\d))?/);
    if (digits) return "0".repeat(Number(digits[1])) + (digits[2] ? `.${"0".repeat(Number(digits[2]))}` : "");
    return part.type === PART.NONE ? "" : "◆";
  }).join("");

const read = (protocol: DroneProtocol) => inavOf(protocol).getCustomOsdElements();
const write = async (protocol: DroneProtocol, draft: Elements, saved: Elements) => {
  for (const [i, element] of draft.elements.entries()) {
    if (JSON.stringify(element) !== JSON.stringify(saved.elements[i])) accepted(await inavOf(protocol).setCustomOsdElement(element));
  }
};
const count = (draft: Elements, saved: Elements) => countRows(draft.elements, saved.elements);

export function CustomOsdPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, setDraft, hasLoaded, page } = useDraftPage<Elements>({ id: "inav-custom-osd", initial: EMPTY, read, write, count });
  const { elements, info } = draft;
  const locked = page.loading;
  const change = (i: number, next: INavCustomOsdElement) => setDraft((d) => ({ ...d, elements: replaceAt(d.elements, i, next) }));
  const visibility = optionsFrom([t("always"), t("whileVariable"), t("whileLogic")]);
  return (
    <FcPage
      id="inav-custom-osd"
      title={tPage("customOsd")}
      help={tPage("customOsdHelp")}
      visual={
        <OsdPicture label={t("customPicture")} cols={COLS} rows={Math.max(8, elements.length + 2)}
          items={elements.map((e, i) => ({ id: String(e.index), col: 2, row: i + 1, text: `${e.index + 1}  ${sample(e)}` }))} />
      }
      {...page}
    >
      <Card title={t("elements")} state={!hasLoaded ? "loading" : elements.length === 0 ? "empty" : "ready"} emptyText={t("noElements")} className="h-auto">
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead><tr><th className="w-6">#</th><th>{t("text")}</th><th>{t("shows")}</th><th>{t("visible")}</th></tr></thead>
            <tbody>
              {elements.map((element, i) => (
                <tr key={element.index}>
                  <td className="align-top! pt-2 font-mono text-text-tertiary">{i + 1}</td>
                  <td className="min-w-32 align-top!">
                    <Input aria-label={`${t("text")} ${i + 1}`} value={element.text} maxLength={info.textLength} disabled={locked}
                      // The character generator has ASCII only.
                      onChange={(e) => change(i, withText(element, e.target.value.replace(/[^\x20-\x7e]/g, "")))} />
                  </td>
                  <td>
                    {element.parts.map((part, p) => (
                      <div key={p} className="mb-1 flex min-w-44 gap-1">
                        <SelectCell label={t("part", { n: p + 1, element: i + 1 })} value={part.type} options={PART_OPTIONS} disabled={locked}
                          onChange={(type) => change(i, { ...element, parts: replaceAt(element.parts, p, { type }) })} />
                        {part.type > PART.TEXT && (
                          <NumberCell className="w-14!" label={t("partValue", { n: p + 1, element: i + 1 })} value={part.value} min={0} max={255} disabled={locked}
                            onChange={(value) => change(i, { ...element, parts: replaceAt(element.parts, p, { value }) })} />
                        )}
                      </div>
                    ))}
                  </td>
                  <td className="align-top!">
                    <div className="flex min-w-40 gap-1">
                      <SelectCell label={`${t("visible")} ${i + 1}`} value={element.visibility.type} options={visibility} disabled={locked}
                        onChange={(type) => change(i, { ...element, visibility: { type, value: type === 0 ? 0 : element.visibility.value } })} />
                      {element.visibility.type !== 0 && (
                        <NumberCell className="w-14!" label={t("visibleValue", { n: i + 1 })} value={element.visibility.value} min={0} max={element.visibility.type === 1 ? 7 : 63} disabled={locked}
                          onChange={(value) => change(i, { ...element, visibility: { ...element.visibility, value } })} />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </FcPage>
  );
}
