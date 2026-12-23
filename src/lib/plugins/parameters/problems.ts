/**
 * @module plugins/parameters/problems
 * @description What a manifest's settings got wrong, as data. The parsers drop
 * the faulty part, report it here and carry on, so one mistake never hides the
 * rest of a panel. At run time a problem is a console warning; the preview
 * page lists them.
 * @license GPL-3.0-only
 */

export const SETTINGS_PROBLEM_CODES = [
  "parameterKey",
  "duplicateKey",
  "schema",
  "binding",
  "widget",
  "condition",
  "orderWith",
  "option",
  "sectionId",
  "duplicateSection",
  "group",
  "visualKind",
  "visualRole",
  "visualEmpty",
  "missingKey",
  "preset",
  "live",
  "step",
  "shape",
  "shapeLimit",
  "text",
  "noDefault",
] as const;

export type SettingsProblemCode = (typeof SETTINGS_PROBLEM_CODES)[number];

export interface SettingsProblem {
  code: SettingsProblemCode;
  /** The parameter key, section id or string key it is about. */
  at: string;
  /** The value or name that is wrong. */
  detail?: string;
}

export type ReportProblem = (problem: SettingsProblem) => void;

export const warnProblem: ReportProblem = ({ code, at, detail }) => {
  console.warn(`Extension settings: ${code} at "${at}"${detail === undefined ? "" : `: ${detail}`}`);
};
