"use client";

/**
 * @module fc/visuals/SigningVisual
 * @description Who sends to the flight controller, and whether each one signs
 * what it sends.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Label, VisualFrame } from "./VisualFrame";

const BOX = { w: 116, h: 60 };

function Sender({ y, name, signs, note }: { y: number; name: string; signs: boolean; note: string }) {
  return (
    <g>
      <rect x={14} y={y - BOX.h / 2} width={BOX.w} height={BOX.h} rx={10} className={signs ? "fill-accent-primary/15 stroke-accent-primary" : "fill-bg-tertiary stroke-border-strong"} />
      <Label x={14 + BOX.w / 2} y={y} size={13} tone="ink">{name}</Label>
      <path d={`M${14 + BOX.w} ${y}H200L262 150`} className={signs ? "fill-none stroke-accent-primary" : "fill-none stroke-border-strong"} strokeWidth={3} strokeDasharray={signs ? undefined : "5 5"} strokeLinejoin="round" />
      <g transform={`translate(168 ${y})`} className={signs ? "text-accent-primary" : "text-text-tertiary"}>
        <circle r={15} className="fill-bg-secondary stroke-current" strokeWidth={1.5} />
        <rect x={-6} y={-2} width={12} height={9} rx={2} className="fill-current" />
        <path d={signs ? "M-4 -2v-3a4 4 0 0 1 8 0v3" : "M-4 -2v-3a4 4 0 0 1 8 0"} className="fill-none stroke-current" strokeWidth={2} />
      </g>
      <Label x={14 + BOX.w / 2} y={y + BOX.h / 2 + 13}>{note}</Label>
    </g>
  );
}

export function SigningVisual({ browserSigns, nodeSigns, fingerprint }: {
  browserSigns: boolean;
  /** Null when nothing has said yet whether the node keeps a key. */
  nodeSigns: boolean | null;
  fingerprint: string | null;
}) {
  const t = useTranslations("fcVisuals.signing");
  const says = (signs: boolean | null) => (signs === null ? t("unknown") : signs ? t("signed") : t("unsigned"));
  return (
    <VisualFrame label={t("label", { browser: says(browserSigns), node: says(nodeSigns) })}>
      <Sender y={84} name={t("browser")} signs={browserSigns} note={says(browserSigns)} />
      <Sender y={212} name={t("node")} signs={nodeSigns === true} note={says(nodeSigns)} />
      <rect x={262} y={100} width={124} height={100} rx={12} className="fill-bg-tertiary stroke-border-strong" strokeWidth={1.5} />
      <Label x={324} y={140} size={13} tone="ink">{t("vehicle")}</Label>
      <Label x={324} y={164} size={11}>{browserSigns && fingerprint ? t("key", { id: fingerprint.slice(0, 8) }) : t("noKey")}</Label>
    </VisualFrame>
  );
}
