"use client";

/**
 * @module command/nodes-view/MeshReachMap
 * @description The live node-to-node reach graph — the fleet's connection fabric
 * drawn as vertices and edges converging on the GCS at the centre.
 *
 * A solid edge is a data path (LAN / tailnet / a directly-connected board); a
 * dashed edge is a mesh / relay stream. Colour names the bearer. A relay stream
 * animates a flow toward the sink ONLY when it is a proven, live link — a
 * received-side frame was heard — and never when the operator prefers reduced
 * motion. An unverified, stale, or down link is drawn dashed and dimmed, never
 * as a confident, solid, flowing path (no fabricated reading, no unproven link), so the redundancy the
 * map shows is redundancy the rows can actually prove.
 *
 * The graph is supplementary: every fact it draws is also in the table beside
 * it, and the relay-streams list below is its text equivalent. The SVG carries a
 * one-line summary for assistive tech rather than being the only way in.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useRef } from "react";
import { useTranslations } from "next-intl";

import type {
  BearerVerification,
  NodeBearerKind,
} from "@/lib/nodes/node-bearer";
import {
  MESH_GCS_ID,
  type MeshEdge,
  type MeshGraph,
  type MeshVertex,
} from "@/lib/nodes/mesh-graph";
import { layoutMeshGraph, type Point } from "@/lib/nodes/mesh-layout";
import { useElementSize } from "@/hooks/use-element-size";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";
import { spreadLabels, type MeshLabel } from "./mesh-labels";

/** The drawing takes its panel's size, one unit to the pixel, within these. */
const MIN_WIDTH = 320;
const MIN_HEIGHT = 250;
const MAX_HEIGHT = 520;
/** Room for a name left and right of the nodes, and above and below them. */
const LABEL_ROOM = 120;
const EDGE = 20;
const MIN_RADIUS_X = 90;
/** The nodes' ellipse is at most this many times wider than it is high. */
const MAX_STRETCH = 2.5;
/** The square `layoutMeshGraph` works in, and the radius of its outer ring. */
const LAYOUT = 260;
const LAYOUT_RADIUS = 90;
const LABEL_PX = 11;
/** Two names on one side are this far apart, which also clears a node's ring. */
const LABEL_GAP = 14;
/** Mean advance of one label character, for cutting a name at the edge. */
const CHAR_PX = 5.9;

/** One colour per bearer — the legend the operator reads the graph by. */
const BEARER_STROKE: Record<NodeBearerKind, string> = {
  lan: "var(--color-status-success)",
  wfb: "var(--color-status-warning)",
  tailnet: "var(--color-accent-primary)",
  "direct-fc": "var(--node-accent-fc)",
  none: "var(--color-text-tertiary)",
};

/** How much a bearer's own colour survives its verification. A down / no-signal
 * edge is greyed outright; the rest keep their colour and lose opacity. */
const EDGE_OPACITY: Record<BearerVerification, number> = {
  verified: 0.95,
  unverified: 0.55,
  stale: 0.4,
  down: 0.3,
};

function edgeStroke(edge: MeshEdge): string {
  if (edge.verification === "down" || edge.bearer === "none") {
    return "var(--color-text-tertiary)";
  }
  return BEARER_STROKE[edge.bearer];
}

/** A vertex ring reads the node's liveness, so a dark node never rings green. */
function vertexRing(vertex: MeshVertex): string {
  if (vertex.kind === "gcs") return "var(--color-accent-primary)";
  if (vertex.liveness === "live") return "var(--color-status-success)";
  if (vertex.liveness === "stale") return "var(--color-status-warning)";
  return "var(--color-text-tertiary)";
}

export function MeshReachMap({ graph }: { graph: MeshGraph }) {
  const t = useTranslations("nodesView.meshMap");
  // Off-view relay parents are terminals, not fleet nodes, so the count stays
  // honest.
  const nodeCount = graph.vertices.filter((v) => v.kind === "node").length;
  if (nodeCount === 0) {
    return <p className="m-auto p-4 text-center text-xs text-text-tertiary">{t("empty")}</p>;
  }
  return <ReachDrawing graph={graph} nodeCount={nodeCount} />;
}

function ReachDrawing({ graph, nodeCount }: { graph: MeshGraph; nodeCount: number }) {
  const t = useTranslations("nodesView.meshMap");
  const reducedMotion = usePrefersReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(boxRef);
  const width = Math.max(MIN_WIDTH, size?.w ?? 0);
  const height = size?.w
    ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round((width * size.h) / size.w)))
    : MIN_HEIGHT;
  const { positions, labelY } = useMemo(() => {
    const ry = height / 2 - EDGE;
    const rx = Math.max(MIN_RADIUS_X, Math.min(width / 2 - LABEL_ROOM, ry * MAX_STRETCH));
    const at = new Map<string, Point>();
    const labels: MeshLabel[] = [];
    for (const [id, p] of layoutMeshGraph(graph, LAYOUT)) {
      const x = width / 2 + ((p.x - LAYOUT / 2) / LAYOUT_RADIUS) * rx;
      const y = height / 2 + ((p.y - LAYOUT / 2) / LAYOUT_RADIUS) * ry;
      at.set(id, { x, y });
      if (id !== MESH_GCS_ID) labels.push({ id, side: x >= width / 2 ? "right" : "left", y });
    }
    return {
      positions: at,
      labelY: spreadLabels(labels, { gap: LABEL_GAP, min: LABEL_PX / 2, max: height - LABEL_PX / 2 }),
    };
  }, [graph, width, height]);

  // The bearers actually present, in a stable order — the legend advertises only
  // what the graph draws, never a bearer with no edge (no fabricated reading).
  const bearers = useMemo(() => {
    const seen = new Set<NodeBearerKind>();
    for (const edge of graph.edges) seen.add(edge.bearer);
    return (Object.keys(BEARER_STROKE) as NodeBearerKind[]).filter((b) =>
      seen.has(b),
    );
  }, [graph.edges]);

  const relayCount = graph.edges.filter(
    (e) => e.style === "relay" && e.primary,
  ).length;
  const summary = t("summary", {
    nodes: nodeCount,
    paths: graph.edges.length,
    relays: relayCount,
  });

  return (
    <div className="flex min-h-[290px] min-w-0 flex-1 flex-col">
      <div ref={boxRef} className="relative min-h-0 w-full flex-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={summary}
          className="absolute inset-0 h-full w-full"
        >
          <g>
            {graph.edges.map((edge) => (
              <EdgeLine
                key={edge.id}
                edge={edge}
                from={positions.get(edge.from)}
                to={positions.get(edge.to)}
                reducedMotion={reducedMotion}
              />
            ))}
          </g>
          <g>
            {graph.vertices.map((vertex) => (
              <VertexDot
                key={vertex.id}
                vertex={vertex}
                at={positions.get(vertex.id)}
                labelY={labelY.get(vertex.id)}
                width={width}
              />
            ))}
          </g>
        </svg>
      </div>

      {bearers.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 px-1" aria-label={t("legend")}>
          {bearers.map((bearer) => (
            <li key={bearer} className="flex items-center gap-1 text-2xs text-text-tertiary">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 rounded"
                style={{ backgroundColor: BEARER_STROKE[bearer] }}
              />
              {t(`bearer.${bearer}`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EdgeLine({
  edge,
  from,
  to,
  reducedMotion,
}: {
  edge: MeshEdge;
  from: Point | undefined;
  to: Point | undefined;
  reducedMotion: boolean;
}) {
  if (!from || !to) return null;
  const dashed = edge.style === "relay" || edge.verification !== "verified";
  // A relay stream flows only when it is a proven, live link — and never under a
  // reduced-motion preference.
  const flowing =
    edge.style === "relay" && edge.verification === "verified" && !reducedMotion;
  return (
    <line
      data-testid="mesh-edge"
      data-edge={edge.id}
      data-bearer={edge.bearer}
      data-verification={edge.verification}
      data-style={edge.style}
      data-flowing={flowing || undefined}
      x1={from.x}
      y1={from.y}
      x2={to.x}
      y2={to.y}
      stroke={edgeStroke(edge)}
      strokeWidth={edge.primary ? 1.75 : 1}
      strokeOpacity={EDGE_OPACITY[edge.verification]}
      strokeDasharray={dashed ? "5 4" : undefined}
      className={cn(flowing && "mesh-flow")}
    />
  );
}

function VertexDot({
  vertex,
  at,
  labelY = at?.y,
  width,
}: {
  vertex: MeshVertex;
  at: Point | undefined;
  /** The name's own height, where a neighbour's name moved it off the node's. */
  labelY?: number;
  /** The drawing's width. */
  width: number;
}) {
  const t = useTranslations("nodesView.meshMap");
  if (!at || labelY === undefined) return null;
  const isGcs = vertex.kind === "gcs";
  const isOffView = vertex.kind === "offview";
  // The GCS circle holds its own name: lines come in from every side, and the
  // filled circle covers them.
  const r = isGcs ? 17 : isOffView ? 5 : 6;
  // An off-view parent is drawn dashed and dim: it names where a relay reaches
  // without pretending to be a present, live fleet node (no fabricated reading).
  const offViewLabel = vertex.name
    ? t("offViewNode", { name: vertex.name })
    : t("offViewRelay");
  const label = isGcs ? "GCS" : isOffView ? offViewLabel : vertex.name;
  // A name reads outward from its node, and is cut only where the panel ends.
  const outward = at.x >= width / 2;
  const labelX = isGcs ? at.x : at.x + (outward ? r + 3 : -(r + 3));
  const room = Math.max(3, Math.floor((outward ? width - labelX : labelX) / CHAR_PX));
  return (
    <g>
      <circle
        cx={at.x}
        cy={at.y}
        r={r}
        fill="var(--color-bg-secondary)"
        stroke={vertexRing(vertex)}
        strokeWidth={isGcs ? 2 : 1.5}
        strokeOpacity={isOffView ? 0.55 : 1}
        strokeDasharray={isOffView ? "2 2" : undefined}
      />
      <title>{label}</title>
      <text
        x={labelX}
        y={labelY + 4}
        textAnchor={isGcs ? "middle" : outward ? "start" : "end"}
        fontSize={LABEL_PX}
        fill={isGcs ? "var(--color-text-primary)" : "var(--color-text-secondary)"}
        opacity={isOffView ? 0.7 : 1}
        // Lines pass behind the words.
        paintOrder="stroke"
        stroke="var(--color-bg-secondary)"
        strokeWidth={3}
      >
        {label.length > room ? `${label.slice(0, room - 1)}…` : label}
      </text>
    </g>
  );
}
