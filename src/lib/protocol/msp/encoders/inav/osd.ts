/**
 * iNav OSD encoders: custom elements and the element layouts.
 *
 * @module protocol/msp/encoders/inav/osd
 */

import type { INavCustomOsdElement, INavCustomOsdElementsInfo, INavOsdLayoutItem } from '@/lib/protocol/types/inav';

/**
 * Encode MSP2_INAV_SET_CUSTOM_OSD_ELEMENTS (0x2102) payload for one element.
 * The FC accepts exactly 1 + partCount x 3 + 3 + textLength bytes:
 *
 * U8  index
 * partCount x (U8 type, U16 value)
 * U8  visibilityType, U16 visibilityValue
 * textLength bytes of ASCII text, NUL-padded
 *
 * `info` is the FC's own MSP2_INAV_CUSTOM_OSD_ELEMENTS reply, so the frame
 * always matches the size the firmware checks for.
 */
export function encodeMspINavSetCustomOsdElement(
  el: INavCustomOsdElement,
  info: INavCustomOsdElementsInfo,
): Uint8Array {
  if (el.parts.length !== info.partCount) {
    throw new Error(`Custom OSD element needs ${info.partCount} parts, got ${el.parts.length}`);
  }
  const buf = new Uint8Array(1 + info.partCount * 3 + 3 + info.textLength);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, el.index);
  let offset = 1;
  for (const part of el.parts) {
    dv.setUint8(offset, part.type);
    dv.setUint16(offset + 1, part.value, true);
    offset += 3;
  }
  dv.setUint8(offset, el.visibility.type);
  dv.setUint16(offset + 1, el.visibility.value, true);
  offset += 3;
  const text = el.text.slice(0, info.textLength);
  for (let i = 0; i < text.length; i++) {
    buf[offset + i] = text.charCodeAt(i) & 0x7f;
  }
  return buf;
}

/** Encode MSP2_INAV_OSD_SET_LAYOUT_ITEM (0x2013): U8 layout, U8 item, U16 position word. */
export function encodeMspINavSetOsdLayoutItem({ layout, item, position }: INavOsdLayoutItem): Uint8Array {
  return new Uint8Array([layout, item, position & 0xff, position >> 8]);
}
