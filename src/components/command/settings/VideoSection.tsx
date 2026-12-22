"use client";

/**
 * @module command/settings/VideoSection
 * @description The camera streams and encode preferences the drone persists.
 * The `cameras[]` list is managed on the Cameras tab, so it is read-only here.
 * Once that list has entries, each stream encodes from its own settings and the
 * single camera block is never read, so its orientation and bitrate are offered
 * only on a single-stream node.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import {
  ConfigIntField,
  ConfigReadonlyRow,
  ConfigSelectField,
  ConfigToggleField,
  ReadoutRow,
} from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";

/** One entry of the persisted top-level `cameras[]` list, defensively
 * parsed: a malformed entry renders what it has, never a guess. */
export interface CameraLegEntry {
  id: string | null;
  role: string | null;
  source: string | null;
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  enabled: boolean;
  /** Clockwise image rotation in degrees (0|90|180|270), default 0. */
  rotation: number;
  /** Horizontal image flip, default false. */
  hflip: boolean;
  /** Vertical image flip, default false. */
  vflip: boolean;
  /** The vision engine owns (captures) this camera. */
  capture: boolean;
  format: string | null;
  exposure_us: number | null;
  gain: number | null;
  trigger: string | null;
}

/** Parse the top-level `cameras[]` config list. Returns null when the config
 * has not loaded or does not carry a list — distinct from a present-but-empty
 * list (a single-stream node). */
export function parseCameraLegs(
  config: Record<string, unknown> | null,
): CameraLegEntry[] | null {
  const raw = readConfigPath(config, "cameras");
  if (!Array.isArray(raw)) return null;
  const str = (v: unknown): string | null =>
    typeof v === "string" && v.length > 0 ? v : null;
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const rotation = (v: unknown): number => {
    const n = num(v);
    return n === 90 || n === 180 || n === 270 ? n : 0;
  };
  return raw
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .map((e) => ({
      id: str(e.id),
      role: str(e.role),
      source: str(e.source),
      codec: str(e.codec),
      width: num(e.width),
      height: num(e.height),
      fps: num(e.fps),
      // Absent reads enabled (the agent's model default), an explicit false
      // reads disabled.
      enabled: e.enabled !== false,
      rotation: rotation(e.rotation),
      hflip: e.hflip === true,
      vflip: e.vflip === true,
      capture: e.capture === true,
      format: str(e.format),
      exposure_us: num(e.exposure_us),
      gain: num(e.gain),
      trigger: str(e.trigger),
    }));
}

/** Render the orientation transforms of a camera leg as a compact label, or
 * null when everything is at its identity default. */
function formatOrientation(
  rotation: number,
  hflip: boolean,
  vflip: boolean,
): string | null {
  const parts: string[] = [];
  if (rotation) parts.push(`${rotation}°`);
  if (hflip) parts.push("hflip");
  if (vflip) parts.push("vflip");
  return parts.length ? parts.join(" ") : null;
}

/** Format `WxH @ fps` from whatever the entry actually carries. */
function formatShape(
  width: number | null,
  height: number | null,
  fps: number | null,
): string | null {
  const res = width != null && height != null ? `${width}×${height}` : null;
  const rate = fps != null ? `${fps} fps` : null;
  if (res && rate) return `${res} @ ${rate}`;
  return res ?? rate;
}

/** The capture keys of a captured camera as a compact label (format,
 * exposure, gain, trigger), or null for a camera the vision engine does not
 * own. */
function formatCapture(leg: CameraLegEntry): string | null {
  if (!leg.capture) return null;
  const parts: string[] = [];
  if (leg.format) parts.push(leg.format);
  if (leg.exposure_us != null) parts.push(`${leg.exposure_us} µs`);
  if (leg.gain != null) parts.push(`gain ${leg.gain}`);
  if (leg.trigger && leg.trigger !== "none") parts.push(`trigger ${leg.trigger}`);
  return parts.length ? parts.join(" ") : null;
}

/** Read a numeric config value, or null. */
function readNum(
  config: Record<string, unknown> | null,
  path: string,
): number | null {
  const v = readConfigPath(config, path);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function VideoSection() {
  const t = useTranslations("nodeSettings.video");
  const { config } = useSettingsForm();
  const legs = parseCameraLegs(config);

  if (legs !== null && legs.length > 0) {
    return (
      <CardPairs>
        <Card
          title={t("camerasTitle")}
          help={<><p>{t("camerasManagedHint")}</p><p className="mt-1.5">{t("perLegManagedHint")}</p></>}
          bodyClassName="gap-1"
        >
          {legs.map((leg, idx) => (
            <div key={leg.id ?? idx} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md bg-bg-tertiary/50 px-3 py-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="font-mono text-xs text-text-primary">{leg.id ?? t("legNoId")}</span>
                {leg.role && <Badge variant="neutral" size="sm">{leg.role}</Badge>}
                {leg.capture && <Badge variant="info" size="sm">{t("legCaptured")}</Badge>}
                {!leg.enabled && <span className="text-2xs text-text-tertiary">{t("legDisabled")}</span>}
              </span>
              <span className="min-w-0 font-mono text-2xs break-all text-text-secondary">
                {[
                  leg.source,
                  leg.codec,
                  formatShape(leg.width, leg.height, leg.fps),
                  formatOrientation(leg.rotation, leg.hflip, leg.vflip),
                  formatCapture(leg),
                ]
                  .filter((p): p is string => p != null)
                  .join(" · ")}
              </span>
            </div>
          ))}
        </Card>
      </CardPairs>
    );
  }

  return (
    <CardPairs>
      <Card title={t("cameraTitle")} help={t("camerasManagedHint")}>
        <ConfigReadonlyRow configKey="video.camera.source" label={t("sourceLabel")} />
        <ConfigReadonlyRow configKey="video.camera.codec" label={t("codecLabel")} />
        <ReadoutRow
          label={t("resolutionLabel")}
          value={formatShape(
            readNum(config, "video.camera.width"),
            readNum(config, "video.camera.height"),
            readNum(config, "video.camera.fps"),
          )}
        />
        <ConfigIntField
          configKey="video.camera.bitrate_kbps"
          label={t("bitrateLabel")}
          help={t("bitrateHint")}
          min={250}
          max={20000}
        />
      </Card>
      <Card title={t("orientationTitle")} help={t("orientationHint")}>
        <ConfigSelectField
          configKey="video.camera.rotation"
          label={t("rotationLabel")}
          help={t("rotationHint")}
          options={[0, 90, 180, 270].map((deg) => ({ value: String(deg), label: `${deg}°` }))}
          placeholder={t("rotationDefault")}
        />
        <ConfigToggleField configKey="video.camera.hflip" label={t("hflipLabel")} help={t("hflipHint")} />
        <ConfigToggleField configKey="video.camera.vflip" label={t("vflipLabel")} help={t("vflipHint")} />
      </Card>
    </CardPairs>
  );
}
