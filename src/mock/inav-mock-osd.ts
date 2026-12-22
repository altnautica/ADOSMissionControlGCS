/**
 * The demo iNav FC's OSD: custom elements, the layout, and font upload. The
 * config block reads its video system, units, alarms and capacity warning
 * from the named settings, so they cannot disagree.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, MspOsdConfig, MspOsdGeneralConfig } from "@/lib/protocol/types";
import type {
  INavCustomOsdElement,
  INavCustomOsdElementsInfo,
} from "@/lib/protocol/types/inav";
import { INavMockSettings } from "./inav-mock-settings";
import { ok, seedOsdItems } from "./inav-mock-seeds";

/** MSP_OSD_CONFIG flags bit 0: the OSD feature is enabled. */
const OSD_FLAG_FEATURE_ENABLED = 0x01;
/** iNav CUSTOM_ELEMENTS_PARTS. */
const CUSTOM_OSD_PARTS = 3;

export abstract class INavMockOsd extends INavMockSettings {
  private osdWarnings = 0;
  private customOsdElements: INavCustomOsdElement[] = Array.from({ length: 8 }, (_, i) => ({
    index: i,
    parts: Array.from({ length: CUSTOM_OSD_PARTS }, () => ({ type: 0, value: 0 })),
    visibility: { type: 0, value: 0 },
    text: "",
  }));
  private osdItems: Array<{ position: number }> = seedOsdItems();

  private number(name: string): number { return Number(this.settingStore.get(name)?.value ?? 0); }

  async getCustomOsdElements(): Promise<{ info: INavCustomOsdElementsInfo; elements: INavCustomOsdElement[] }> {
    return {
      info: { maxElements: this.customOsdElements.length, textLength: 15, partCount: CUSTOM_OSD_PARTS },
      elements: this.customOsdElements.map((el) => ({
        index: el.index,
        parts: el.parts.map((p) => ({ ...p })),
        visibility: { ...el.visibility },
        text: el.text,
      })),
    };
  }

  async setCustomOsdElement(el: INavCustomOsdElement): Promise<CommandResult> {
    if (el.index >= 0 && el.index < this.customOsdElements.length) {
      this.customOsdElements[el.index] = {
        index: el.index,
        parts: el.parts.map((p) => ({ ...p })),
        visibility: { ...el.visibility },
        text: el.text,
      };
    }
    return ok(`Custom OSD element ${el.index} saved`);
  }

  async getOsdConfig(): Promise<MspOsdConfig> {
    return {
      flags: OSD_FLAG_FEATURE_ENABLED,
      videoSystem: this.number("osd_video_system"),
      units: this.number("osd_units"),
      rssiAlarm: this.number("osd_rssi_alarm"),
      capacityWarning: this.number("battery_capacity_warning"),
      altAlarm: this.number("osd_alt_alarm"),
      enabledWarnings: this.osdWarnings,
      itemCount: this.osdItems.length,
      osdProfileCount: 1,
      osdProfileIndex: 1,
      items: this.osdItems.map((i) => ({ ...i })),
    };
  }

  async writeOsdLayout(items: Array<{ index: number; position: number }>, general?: MspOsdGeneralConfig): Promise<CommandResult> {
    if (general !== undefined) {
      this.osdWarnings = general.enabledWarnings;
      await this.settings.setSetting("osd_video_system", general.videoSystem);
      await this.settings.setSetting("osd_units", general.units);
      await this.settings.setSetting("osd_rssi_alarm", general.rssiAlarm);
      await this.settings.setSetting("osd_alt_alarm", general.altAlarm);
      await this.settings.setSetting("battery_capacity_warning", general.capacityWarning);
    }
    for (const item of items) {
      if (item.index >= 0 && item.index < this.osdItems.length) {
        this.osdItems[item.index] = { position: item.position };
      }
    }
    return ok(`${items.length} OSD elements saved`);
  }

  /**
   * One MSP_OSD_CHAR_WRITE per glyph on hardware, so the progress callback
   * fires per glyph here too and the upload takes real wall time.
   */
  async uploadOsdFont(glyphs: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<CommandResult> {
    for (let i = 0; i < glyphs.length; i++) {
      await new Promise<void>((r) => setTimeout(r, 2));
      onProgress?.(i + 1, glyphs.length);
    }
    return ok(`Wrote ${glyphs.length} glyphs`);
  }
}
