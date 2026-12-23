/**
 * A profile can change while a page is open: by a switch, a stick command, the
 * battery that was plugged in, a VTOL transition. What a page read under one
 * profile is never written into another.
 *
 * @module protocol/msp/profile-guard
 */

export class ProfileChangedError extends Error {
  /** `active` counts from 0, as the flight controller does. */
  constructor(active: number) {
    super(`The vehicle is now on profile ${active + 1}. Refresh to edit it.`)
    this.name = 'ProfileChangedError'
  }
}

/** Throws when the values were read under another profile than `active`; ones never read are not judged. */
export function assertProfile(readUnder: number | undefined, active: number): void {
  if (readUnder !== undefined && readUnder !== active) throw new ProfileChangedError(active)
}
