"use client";

/**
 * @module CommandFleetOverview
 * @description All-paired-agent Command entry screen.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { useCommandFleetStore, type CommandNodeStatus } from "@/stores/command-fleet-store";
import { useClockTick } from "@/lib/agent/freshness";
import { nodeLastSeen, selectNodeLiveness } from "@/lib/nodes/presence";
import { agentEffProfile } from "@/lib/nodes/node-profile";
import { useCommandAgentFleet, type CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";
import { CategoryFilter } from "./shared/CategoryFilter";
import { AgentFeedTile } from "./AgentFeedTile";

const MAX_ACTIVE_FEEDS = 4;

/** Each filter is also a counter: its number is how many tiles it shows. */
type Filter = "all" | "live" | "stale" | "offline" | "video" | "fc" | "gpu";

const MATCHES: Record<Filter, (agent: CommandAgentSummary) => boolean> = {
  all: () => true,
  live: (agent) => agent.liveness === "live",
  stale: (agent) => agent.liveness === "stale",
  offline: (agent) => agent.liveness === "offline",
  video: (agent) => agent.video.state === "live",
  fc: (agent) => agent.system.fcReachable,
  gpu: (agent) => agentEffProfile(agent.profile) === "workstation",
};
const FILTERS = Object.keys(MATCHES) as Filter[];
/** Shown at zero too: they are the answer to "is everyone here?". */
const ALWAYS_SHOWN: Partial<Record<Filter, true>> = { all: true, live: true, offline: true };

interface CommandFleetOverviewProps {
  fleetNodes: FleetNodeEntry[];
  onOpenAgent: (deviceId: string) => void;
  onOpenPairing: () => void;
}

function canRunVideo(
  drone: FleetNodeEntry,
  status: CommandNodeStatus | undefined,
  pausedIds: ReadonlySet<string>,
): boolean {
  if (pausedIds.has(drone.deviceId)) return false;
  if (!status) return false;
  if (!status.videoWhepUrl) return false;
  if (status.videoState !== "running") return false;
  return selectNodeLiveness(drone._id, drone) === "live";
}

export function CommandFleetOverview({
  fleetNodes,
  onOpenAgent,
  onOpenPairing,
}: CommandFleetOverviewProps) {
  const t = useTranslations("commandFleet");
  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  const pinnedNodeIds = useUiPrefsStore((s) => s.pinnedNodeIds);
  const togglePinnedNode = useUiPrefsStore((s) => s.togglePinnedNode);
  const pinnedIds = useMemo(() => new Set(pinnedNodeIds), [pinnedNodeIds]);
  const [pausedIds, setPausedIds] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");

  // Shared 1Hz tick makes liveness and "last seen" labels age without
  // waiting for a status poll. The feed-slot memo depends on it too:
  // canRunVideo reads Date.now(), so a node that goes silent must release its
  // slot as the clock passes the stale threshold.
  const tick = useClockTick();

  const activeVideoIds = useMemo(() => {
    const candidates = fleetNodes
      .filter((drone) => canRunVideo(drone, nodeStatuses[drone.deviceId], pausedIds))
      .sort((a, b) => {
        const pinnedDelta = Number(pinnedIds.has(b.deviceId)) - Number(pinnedIds.has(a.deviceId));
        if (pinnedDelta !== 0) return pinnedDelta;
        const aSeen = nodeLastSeen(a, nodeStatuses[a.deviceId]) ?? 0;
        const bSeen = nodeLastSeen(b, nodeStatuses[b.deviceId]) ?? 0;
        return bSeen - aSeen || a.name.localeCompare(b.name);
      })
      .slice(0, MAX_ACTIVE_FEEDS)
      .map((drone) => drone.deviceId);
    return new Set(candidates);
    // canRunVideo reads Date.now(); the clock tick is what re-derives it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeStatuses, fleetNodes, pausedIds, pinnedIds, tick]);

  const agents = useCommandAgentFleet(fleetNodes, activeVideoIds, pausedIds);

  const counts = useMemo(
    () => FILTERS.map((id) => ({ id, count: agents.filter(MATCHES[id]).length })),
    [agents],
  );
  // A filter whose last node left it falls back to every node.
  const active = counts.some((c) => c.id === filter && (c.count > 0 || ALWAYS_SHOWN[c.id])) ? filter : "all";
  const shown = useMemo(() => agents.filter(MATCHES[active]), [agents, active]);

  function togglePaused(id: string) {
    setPausedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  if (fleetNodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <Cpu size={32} className="mx-auto text-text-tertiary" />
          <h2 className="mt-4 text-base font-semibold text-text-primary">{t("noAgentsTitle")}</h2>
          <p className="mt-2 text-ui text-text-secondary">{t("noAgentsBody")}</p>
          <Button className="mt-4" onClick={onOpenPairing}>
            {t("pairAgent")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <Page variant="wide" title={t("title")} help={t("subtitle")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CategoryFilter
            label={t("filterLabel")}
            categories={counts
              .filter((c) => c.count > 0 || ALWAYS_SHOWN[c.id])
              .map((c) => ({ id: c.id, label: t(`filter.${c.id}`), count: c.count }))}
            active={active}
            onChange={setFilter}
          />
          <span className="text-2xs text-text-tertiary tabular-nums">
            {t("feedBudget", { active: activeVideoIds.size, max: MAX_ACTIVE_FEEDS })}
          </span>
        </div>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3">
          {shown.map((agent) => (
            <AgentFeedTile
              key={agent.identity.deviceId}
              agent={agent}
              pinned={pinnedIds.has(agent.identity.deviceId)}
              paused={pausedIds.has(agent.identity.deviceId)}
              onOpen={onOpenAgent}
              onTogglePin={togglePinnedNode}
              onTogglePause={togglePaused}
            />
          ))}
        </div>

        {shown.length === 0 && <p className="mt-10 text-center text-xs text-text-tertiary">{t("noFilterMatches")}</p>}
      </Page>
    </div>
  );
}
