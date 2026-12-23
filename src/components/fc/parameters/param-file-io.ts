import type { ParameterValue } from "@/lib/protocol/types";
import { serializeParamFile } from "@/lib/formats/param-file-parser";
import { downloadBlob } from "@/lib/download";

export interface ExportParamFileOptions {
  format?: "mp" | "qgc";
  systemId?: number;
  componentId?: number;
  /** Not every parameter of the vehicle is in the list. */
  partial?: boolean;
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain" });
  downloadBlob(blob, filename);
}

/**
 * Download the vehicle's parameters as a Mission Planner .param or QGC .params
 * file. They are what the vehicle holds, without edits that were not written.
 * A list that did not finish loading says so in its file name.
 */
export function exportParamFile(
  parameters: readonly ParameterValue[],
  { format = "mp", partial = false, systemId, componentId }: ExportParamFileOptions = {},
): void {
  const text = serializeParamFile(parameters, { format, systemId, componentId });
  downloadText(`params_${dateStamp()}${partial ? "-partial" : ""}.${format === "qgc" ? "params" : "param"}`, text);
}
