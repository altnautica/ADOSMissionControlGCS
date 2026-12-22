"use client";

/**
 * @module command/nodes-view/LinkCell
 * @description The radio link column.
 *
 * The verdict shown is the agent's own link diagnosis — the reading that says
 * WHY a link is or is not carrying payload — not a verdict this board invents
 * from a signal number. When the agent reports no verdict the cell falls back
 * to the coarse link state, and when it reports neither the cell says so; a
 * link that cannot be diagnosed must never render as healthy.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import type { RadioState } from "@/lib/api/ground-station/types";
import {
  linkDiagLabel,
  linkDiagTone,
  linkStateLabel,
  linkStateTone,
} from "@/components/hardware/radio/labels";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { cn } from "@/lib/utils";
import { UnknownValue, staleClass } from "./cell-primitives";
import type { ReadingFreshness } from "@/lib/nodes/fc-reading";

export function LinkCell({
  radio,
  freshness,
}: {
  radio: RadioState | null;
  freshness: ReadingFreshness;
}) {
  const tNodes = useTranslations("nodesView");
  const tRadio = useTranslations("hardware.radio");

  if (freshness === "none") {
    return <UnknownValue title={tNodes("noLiveReading")} />;
  }
  if (!radio) {
    return <UnknownValue title={tNodes("link.noRadio")} />;
  }

  const diag = radio.linkDiag;

  return (
    <span className={cn("inline-flex items-center gap-1.5", staleClass(freshness))}>
      {diag != null ? (
        <LinkChip tone={linkDiagTone(diag)} title={tRadio("linkDiag.label")}>
          {linkDiagLabel(tRadio, diag)}
        </LinkChip>
      ) : (
        // No diagnosis, so the coarse state is all there is. It still carries
        // its own colour: a transmitting-but-unproven link rendered neutral
        // would sit on the board looking as unremarkable as an idle one.
        <LinkChip tone={linkStateTone(radio.state)} title={tNodes("link.noVerdict")}>
          {linkStateLabel(tRadio, radio.state)}
        </LinkChip>
      )}
      {radio.rssiDbm != null && (
        <span className="whitespace-nowrap font-mono text-2xs tabular-nums text-text-tertiary">
          {radio.rssiDbm} dBm
        </span>
      )}
    </span>
  );
}
