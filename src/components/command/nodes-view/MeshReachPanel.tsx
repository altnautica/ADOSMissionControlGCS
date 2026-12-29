"use client";

/**
 * @module command/nodes-view/MeshReachPanel
 * @description The board's right-hand mesh column: the live reach graph, under a
 * header that collapses it.
 *
 * It resolves the visible rows into reach inputs once (the same reach + bearer
 * facts the table's Reach column reads) and feeds the graph, so the map mirrors
 * the table rather than deriving the fleet's wiring a second, divergent way. The
 * graph is supplementary — the table carries every fact it draws — so it can be
 * collapsed to hand the table more room without losing any information.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Network } from "lucide-react";

import type { NodeRowModel } from "@/lib/nodes/node-rows";
import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import { buildMeshGraph } from "@/lib/nodes/mesh-graph";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";
import { FoldPanel } from "../shared/FoldPanel";
import { useMeshInputs } from "./use-mesh-inputs";
import { MeshReachMap } from "./MeshReachMap";
import { RelayStreamsList } from "./RelayStreamsList";

export function MeshReachPanel({
  rows,
  laneOptions,
}: {
  rows: readonly NodeRowModel[];
  laneOptions: NodeCommandSinkOptions;
}) {
  const t = useTranslations("nodesView.meshMap");
  const open = useUiPrefsStore((s) => !s.collapsedPanels.meshMap);
  const togglePanel = useUiPrefsStore((s) => s.togglePanel);

  const inputs = useMeshInputs(rows, laneOptions);
  const graph = useMemo(() => buildMeshGraph(inputs), [inputs]);

  return (
    <FoldPanel
      title={t("title")}
      icon={Network}
      open={open}
      onToggle={() => togglePanel("meshMap")}
      toggleLabel={open ? t("collapse") : t("expand")}
      className="@min-[1400px]:w-[344px]"
      bodyClassName="flex flex-1 flex-col gap-3 @min-[640px]:flex-row @min-[1400px]:flex-col"
    >
      <MeshReachMap graph={graph} />
      <RelayStreamsList graph={graph} />
    </FoldPanel>
  );
}
