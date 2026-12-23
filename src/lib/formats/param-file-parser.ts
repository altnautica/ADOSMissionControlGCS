/**
 * @module formats/param-file-parser
 * @description Parse/serialize .param (Mission Planner) and .params (QGC) files
 * and diff against FC parameters.
 * @license GPL-3.0-only
 */

export interface ParsedParam {
  name: string;
  value: number;
  /** MAV_PARAM_TYPE when known (QGC 5th column). */
  type?: number;
}

/** A line of a file whose value is a word: an option's name, or a text setting. */
export interface ParsedWord {
  name: string;
  word: string;
}

export interface ParsedParamFile {
  params: ParsedParam[];
  words: ParsedWord[];
}

export interface ParamDiff {
  name: string;
  fileValue: number;
  fcValue: number | null;
  status: "changed" | "added" | "unchanged";
}

export interface SerializeParamOptions {
  format: "mp" | "qgc";
  systemId?: number;
  componentId?: number;
  /** Fallback MAV_PARAM_TYPE for QGC export when not provided per-param. Default 9 (REAL32). */
  defaultType?: number;
}

/** iNav has names that start with a digit (3d_deadband_low). */
const PARAM_NAME_RE = /^\w*[A-Za-z]\w*$/;

function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function isCommentOrHeader(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (t.startsWith("#") || t.startsWith("//") || t.startsWith(";")) return true;
  const low = t.toLowerCase();
  if (low.startsWith("qgc")) return true;
  if (low === "vehicle_id" || low.startsWith("vehicle_id ")) return true;
  return false;
}

function stripInlineComment(line: string): string {
  let out = line;
  for (const sep of ["#", "//", ";"]) {
    const idx = out.indexOf(sep);
    if (idx !== -1) out = out.slice(0, idx);
  }
  return out.trim();
}

/** The number a file or an operator wrote: the whole text, or nothing. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  const value = trimmed === "" ? NaN : Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** `set nav_rth_altitude = 5000`, a line of the Betaflight and iNav command line. */
const SET_LINE = /^set\s+(\w+)\s*=\s*(.*?)\s*$/i;
/** `battery_profile 2`: the settings after it are that profile's. */
const PROFILE_LINE = /^(\w*profile)\s+(\d+)$/i;

/**
 * The `set` lines of a command-line dump. It lists the settings of every
 * profile in turn and ends by selecting the ones that were in use; those are
 * the ones to take, since the vehicle holds one profile's settings at a time.
 */
function parseSetLines(lines: readonly string[]): ParsedParamFile {
  const read: { name: string; text: string; section: string | null; index: string }[] = [];
  const inUse = new Map<string, string>();
  let section: string | null = null;
  for (const line of lines) {
    const profile = PROFILE_LINE.exec(line);
    if (profile) {
      section = profile[1].toLowerCase();
      inUse.set(section, profile[2]);
      continue;
    }
    const set = SET_LINE.exec(line);
    if (set) read.push({ name: set[1], text: set[2], section, index: (section && inUse.get(section)) ?? "" });
  }
  const file: ParsedParamFile = { params: [], words: [] };
  for (const { name, text, section: of, index } of read) {
    if (of !== null && inUse.get(of) !== index) continue;
    const value = parseNumber(text);
    if (value === null) file.words.push({ name, word: text });
    else file.params.push({ name, value });
  }
  return file;
}

/**
 * Parse a parameter file into names and values: Mission Planner (NAME VALUE or
 * NAME,VALUE), QGroundControl (VEHICLE_ID COMPONENT_ID NAME VALUE TYPE), and
 * the `set name = value` lines of a Betaflight or iNav dump.
 */
export function parseParamFile(text: string): ParsedParamFile {
  const lines = normalizeText(text).split("\n");
  const commands = lines.map((line) => line.trim());
  const file = commands.some((line) => SET_LINE.test(line)) ? parseSetLines(commands) : { params: [], words: [] };
  const isDump = file.params.length + file.words.length > 0;
  for (const raw of lines) {
    if (isCommentOrHeader(raw)) continue;
    const line = stripInlineComment(raw);
    if (!line || SET_LINE.test(line) || PROFILE_LINE.test(line)) continue;

    const parts = line.split(/[\s,]+/).filter(Boolean);
    if (parts.length < 2) continue;

    // QGC: sysid compid NAME VALUE [TYPE]
    if (parts.length >= 5) {
      const value = parseNumber(parts[3]);
      if (/^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1]) && PARAM_NAME_RE.test(parts[2]) && value !== null) {
        const type = parseNumber(parts[4]);
        file.params.push({ name: parts[2], value, ...(type !== null && { type }) });
        continue;
      }
    }

    // MP / generic: NAME VALUE. The other commands of a dump start with a name
    // and a number too ("aux 0 0 0 1300 2100"), so there it has to be just that.
    if (isDump && parts.length !== 2) continue;
    const name = parts[0].replace(/"/g, "");
    const value = parseNumber(parts[1]);
    if (PARAM_NAME_RE.test(name) && value !== null) file.params.push({ name, value });
  }
  return file;
}

/** Shortest decimal that reads back as the same float32 (0.135, not 0.13500000536441803). */
function formatParamValue(value: number, type: number | undefined): string {
  if (Number.isInteger(value) || type === 10) return String(value);
  for (let p = 1; p <= 9; p++) {
    const s = value.toPrecision(p);
    if (Math.fround(Number(s)) === value) return String(Number(s));
  }
  return String(value);
}

/**
 * Serialize parameters for download. A text setting has no place in the QGC
 * format; elsewhere it is written as the command that sets it.
 */
export function serializeParamFile(
  rows: ReadonlyArray<{ name: string; value: number; type?: number; text?: string }>,
  options: SerializeParamOptions,
): string {
  const sys = options.systemId ?? 1;
  const comp = options.componentId ?? 1;
  const defaultType = options.defaultType ?? 9;

  if (options.format === "qgc") {
    const lines = [
      "# Onboard parameters",
      "# VEHICLE_ID COMPONENT_ID NAME VALUE TYPE",
      ...rows.filter((r) => r.text === undefined).map(
        (r) => `${sys}\t${comp}\t${r.name}\t${formatParamValue(r.value, r.type)}\t${r.type ?? defaultType}`,
      ),
    ];
    return lines.join("\n") + "\n";
  }

  return rows.map((r) => (r.text === undefined ? `${r.name} ${formatParamValue(r.value, r.type)}` : `set ${r.name} = ${r.text}`)).join("\n") + (rows.length ? "\n" : "");
}

/**
 * FC parameter values arrive as float32 (PARAM_VALUE) widened to a double,
 * while file values are parsed from decimal text. Compare both at float32
 * precision so a value saved from the same FC reads as unchanged.
 */
function sameParamValue(a: number, b: number): boolean {
  return Math.fround(a) === Math.fround(b);
}

/**
 * Compare file params against current FC params.
 * Returns a diff array sorted by status (changed first, then added, then unchanged).
 */
export function compareParams(
  fileParams: readonly ParsedParam[],
  fcParams: ReadonlyMap<string, number>,
): ParamDiff[] {
  const diffs: ParamDiff[] = [];

  for (const fp of fileParams) {
    const fcValue = fcParams.get(fp.name);
    if (fcValue === undefined) {
      diffs.push({ name: fp.name, fileValue: fp.value, fcValue: null, status: "added" });
    } else if (!sameParamValue(fcValue, fp.value)) {
      diffs.push({ name: fp.name, fileValue: fp.value, fcValue, status: "changed" });
    } else {
      diffs.push({ name: fp.name, fileValue: fp.value, fcValue, status: "unchanged" });
    }
  }

  const order: Record<string, number> = { changed: 0, added: 1, unchanged: 2 };
  diffs.sort((a, b) => {
    const o = order[a.status] - order[b.status];
    if (o !== 0) return o;
    return a.name.localeCompare(b.name);
  });

  return diffs;
}
