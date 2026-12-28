"use client";

/**
 * @module ground-station/links/LinksTab
 * @description The Links surface of a ground station: how its fleet is linked
 * right now. The counts, a card per hotspot, for the router and per long-range
 * radio group, and a row per drone with what can be done to it. Reads the table
 * `FleetMembersBridge` polls and asks it to poll every second while open.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page } from "@/components/ui/page";
import type { FleetSummary } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { fleetContext, useFleetMembersStore, useFleetMembersWatch } from "@/stores/ground-station/fleet-members-store";
import { cn } from "@/lib/utils";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { AddDronesDialog } from "./AddDronesDialog";
import { FleetTable } from "./FleetTable";
import { HotspotCard, RadioGroupCard, RouterCard } from "./LinkCards";
import { ReservedSlots } from "./ReservedSlots";
import { REBALANCING, useFleetOperations } from "./use-fleet-operations";

function Counts({ summary }: { summary: FleetSummary }) {
  const t = useTranslations("fleetLinks");
  const tVideo = useTranslations("fleetVideo");
  const counts: { label: string; value: number | string; alert?: boolean }[] = [
    { label: t("drones"), value: summary.drones },
    { label: tVideo("linkWifi"), value: summary.wifi },
    { label: tVideo("linkRadio"), value: summary.rtl },
    { label: tVideo("linkNone"), value: summary.offline, alert: summary.offline > 0 },
    { label: t("inFocus"), value: t("ofMax", { used: summary.focus_used, max: summary.focus_max }) },
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
      {counts.map(({ label, value, alert }) => (
        <div key={label} className="flex items-baseline gap-1.5">
          <dt className="text-text-secondary">{label}</dt>
          <dd className={cn("font-semibold tabular-nums", alert ? "text-status-warning" : "text-text-primary")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StationLinks({ groundDeviceId, ctx }: { groundDeviceId: string; ctx: RequestContext }) {
  const t = useTranslations("fleetLinks");
  useFleetMembersWatch();
  const fleet = useFleetMembersStore((s) => s.byGround[groundDeviceId]);
  const operations = useFleetOperations(groundDeviceId, ctx);
  const [adding, setAdding] = useState(false);

  const doc = fleet?.doc;
  return (
    <Page
      variant="wide"
      title={t("title")}
      help={t("help")}
      actions={
        <>
          {doc && doc.hotspots.length > 1 && doc.members.some((m) => !m.via_router) && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Scale size={14} aria-hidden />}
              loading={operations.busy.has(REBALANCING)}
              disabled={fleet.stale}
              title={fleet.stale ? t("stationSilent") : undefined}
              onClick={() => operations.ask({ kind: "rebalance" })}
            >
              {t("rebalance")}
            </Button>
          )}
          <Button size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => setAdding(true)}>
            {t("addDrones")}
          </Button>
        </>
      }
    >
      {!doc ? (
        <p role="status" className="text-xs text-text-tertiary">
          {t("noTable")}
        </p>
      ) : (
        <>
          {fleet.stale && (
            <p role="status" className="text-xs text-status-warning">
              {t("stale")}
            </p>
          )}
          <Counts summary={doc.summary} />
          {(doc.hotspots.length > 0 || doc.router || doc.radio_groups.length > 0) && (
            <div className="grid gap-3 @min-[640px]:grid-cols-2 @min-[1200px]:grid-cols-4">
              {doc.hotspots.map((h) => (
                <HotspotCard
                  key={h.id}
                  hotspot={h}
                  stale={fleet.stale}
                  members={doc.members.filter((m) => m.bearer === "wifi" && m.ap_id === h.id)}
                />
              ))}
              {doc.router && <RouterCard router={doc.router} stale={fleet.stale} />}
              {doc.radio_groups.map((g) => (
                <RadioGroupCard key={g.id} group={g} stale={fleet.stale} />
              ))}
            </div>
          )}
          {/* The page scrolls the table; as a flex child the card would shrink and scroll it a second time. */}
          <div className="shrink-0">
            <Card
              padding={doc.members.length === 0}
              state={doc.members.length === 0 ? "empty" : "ready"}
              emptyText={t("noDrones")}
            >
              <FleetTable fleet={fleet} ctx={ctx} operations={operations} />
            </Card>
          </div>
          {doc.reserved.length > 0 && (
            <div className="shrink-0">
              <ReservedSlots reserved={doc.reserved} stale={fleet.stale} operations={operations} />
            </div>
          )}
        </>
      )}
      {adding && <AddDronesDialog ctx={ctx} doc={doc ?? null} onClose={() => setAdding(false)} />}
      {operations.dialogs}
    </Page>
  );
}

export function LinksTab({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("fleetLinks");
  // Pairing, or a changed address, changes where the calls go.
  useLocalNodesStore((s) => s.nodes);
  const ctx = nodeDeviceId ? fleetContext(nodeDeviceId) : null;
  if (!nodeDeviceId || !ctx) {
    return (
      <Page variant="wide" title={t("title")}>
        <p className="text-xs text-text-tertiary">{t("notPaired")}</p>
      </Page>
    );
  }
  return <StationLinks key={nodeDeviceId} groundDeviceId={nodeDeviceId} ctx={ctx} />;
}
