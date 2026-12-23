/**
 * Slot tables over MSP: the FC reports a table whole and takes it one slot at
 * a time.
 *
 * @module protocol/msp-adapter/slots
 */

/**
 * Whether the table the FC reported already holds a slot's write frame. The
 * frame is the slot number followed by the same bytes the table has for it;
 * anything the frame carries beyond `slotBytes` is not compared.
 */
export function holdsSlot(table: Uint8Array, slotBytes: number, frame: Uint8Array): boolean {
  const at = frame[0] * slotBytes
  if (at + slotBytes > table.length) return false
  for (let i = 0; i < slotBytes; i++) {
    if (table[at + i] !== frame[1 + i]) return false
  }
  return true
}
