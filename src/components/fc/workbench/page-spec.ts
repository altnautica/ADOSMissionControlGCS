/**
 * @module fc/workbench/page-spec
 * @description The data a configuration page is made of. A page lists the
 * parameters it edits, in groups, and names the drawing beside them; the
 * workbench reads, renders, checks and saves them. Text fields hold locale
 * keys, never sentences: `fcPages.*` for a page, `fcGroups.*` for a group and
 * `fcFields.*` for a field.
 * @license GPL-3.0-only
 */

import type { ComponentType } from "react";
import type { VehicleClass, VehicleInfo } from "@/lib/protocol/types";
import type { FirmwareFamily } from "./vehicle-gate";

/** What a page may ask about the vehicle itself: its release, its MSP API version, its class. Null until it identified itself. */
export type FcVehicle = Readonly<VehicleInfo> | null;

/** A sentence about the page's values: an `fcPages.*` key and what it names. */
export interface FcMessage {
  key: string;
  values?: Record<string, string | number>;
}

/** Why the page cannot be saved as it is. */
export interface FcProblem extends FcMessage {
  /**
   * The parameters it is about. Each of their rows shows the sentence, and Save
   * is refused only when one of them was edited: a vehicle that already holds a
   * crossed pair must still be able to save something else. Without a list the
   * problem refuses every save.
   */
  params?: readonly string[];
}

/** The page's values as the vehicle reported them, staged edits included. */
export interface FcValues {
  /** Undefined when the vehicle lacks the parameter or has not answered. */
  get(param: string): number | undefined;
  has(param: string): boolean;
}

export interface FcVisualProps {
  values: FcValues;
  dirty: ReadonlySet<string>;
  /** Stage a value, exactly as the field beside the drawing would. */
  set(param: string, v: number): void;
}

/** What the last save asked for, and what the vehicle holds instead. */
export interface SettledValue {
  asked: number;
  held: number;
}

export interface FcActionsProps {
  /** Reads the page again, after the vehicle changed what its settings mean. */
  reload: () => void;
}

export interface FcToolsProps extends FcVisualProps, FcActionsProps {
  /** Set where the vehicle made something else of the last save. */
  settledAt: (param: string) => SettledValue | undefined;
}

export type FcFieldKind = "number" | "slider" | "enum" | "bitmask" | "toggle";

export interface FcFieldSpec {
  /** Current parameter name, resolved to the spelling the vehicle has. */
  param: string;
  /** `fcFields.*` key; without one the row shows the metadata's own name. */
  label?: string;
  /** Read as a name when neither a label nor the metadata gives one. */
  short?: string;
  /** Without one the metadata decides: bits, options, on/off or a number. */
  kind?: FcFieldKind;
  unit?: string;
  /** Shown value divided by the stored one: 0.01 shows centimetres as metres. */
  scale?: number;
  /** Step of the shown value. */
  step?: number;
  /** Of an enum's values, the ones that fit; the vehicle's own value always stays. */
  options?: readonly number[];
  /** Names for values the metadata does not name, as `fcFields.*` keys. Gives an enum its options where the metadata has none. */
  valueLabels?: Readonly<Record<number, string>>;
  /** What a toggle writes when switched on, where that is not 1: a circuit breaker's own number. Off is 0. */
  onValue?: number;
  /** How the field reads when that depends on another setting or on the vehicle: a rate model, a unit switch, a release. */
  reads?: (v: FcValues, vehicle: FcVehicle) => Pick<FcFieldSpec, "label" | "unit" | "scale" | "step" | "options" | "valueLabels">;
  /** Vehicles that have it, when only some of the page's vehicles do. */
  vehicleClasses?: VehicleClass[];
  /** Folded away or, when false, kept in sight; without it the metadata decides. */
  advanced?: boolean;
  showWhen?: (v: FcValues, vehicle: FcVehicle) => boolean;
}

/** A family of numbered parameters laid out as a table: SERVO1_MIN is row 1, column MIN. */
export interface FcTableSpec {
  /** Splits a name into the named groups `row` and `col`. */
  parse: RegExp;
  /** `fcFields.*` key of a row's name, with `n` for its number. */
  row: string;
  /** Added to the number in the name, where names count from 0. */
  offset?: number;
  /** In order: the `col` part of a name and the `fcFields.*` key of its heading. A `wide` one holds the long names; the other lists make room for it. */
  columns: readonly { col: string; label: string; wide?: true }[];
  /** Needs the full page width, though it has few columns. */
  wide?: true;
  /** Rows in use; the ones after them are left out. */
  rows?: (v: FcValues) => number | undefined;
}

export interface FcGroupSpec {
  id: string;
  /** `fcGroups.*` key. */
  title: string;
  /** `fcGroups.*` key. */
  help?: string;
  fields?: FcFieldSpec[];
  /** Adds every parameter the vehicle has that matches, after `fields`. */
  match?: RegExp;
  /** Taken off the names `match` found, where the page already says it: /^vtx_/. */
  strip?: RegExp;
  /** One row per number instead of one per parameter. The card takes the full width. */
  table?: FcTableSpec;
  /** Edits the group's fields itself, instead of one row each. The card takes the full width. */
  body?: ComponentType<FcVisualProps>;
  /** Firmware the group's names belong to, on a page several firmwares share. */
  firmware?: FirmwareFamily[];
  vehicleClasses?: VehicleClass[];
  showWhen?: (v: FcValues) => boolean;
}

export interface FcPageSpec {
  id: string;
  /** `fcPages.*` key. */
  title: string;
  /** `fcPages.*` key. */
  help: string;
  groups: FcGroupSpec[];
  /** Without one the controls take the full width. */
  visual?: ComponentType<FcVisualProps> | ComponentType;
  /** Whether there is anything to draw with these values; without one the drawing always shows. */
  visualWhen?: (v: FcValues) => boolean;
  /** What the page does besides editing parameters: cards under the fields. */
  tools?: ComponentType<FcToolsProps> | ComponentType<FcVisualProps & FcActionsProps> | ComponentType<FcVisualProps> | ComponentType;
  /** Right end of the title row, for what decides which settings these are: a profile. */
  actions?: ComponentType<FcActionsProps>;
  /** Why the page cannot be saved as it is; several when more than one pair is wrong. */
  problem?: (v: FcValues, vehicle: FcVehicle) => FcProblem | readonly FcProblem[] | null;
  /** Asked before a save that has a consequence beyond its values: `changed` holds the edited names. */
  confirm?: (v: FcValues, changed: ReadonlySet<string>, vehicle: FcVehicle) => FcMessage | null;
  /** Words the settings search also finds this page by, as an operator would type them. */
  search?: string[];
}
