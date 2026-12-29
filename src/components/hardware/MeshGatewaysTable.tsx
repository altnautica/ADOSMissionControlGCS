"use client";

/**
 * @module MeshGatewaysTable
 * @description Cloud uplink gateways advertised on the mesh. Highlights
 * the currently selected gateway and offers a Pin button to bias the
 * selection. Pinning is non-destructive; an off button reverts to auto.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import type { MeshGatewayPreferenceUpdate } from "@/lib/api/ground-station-api";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { meshApiFromAgent } from "@/lib/api/ground-station/mesh-source";

export function MeshGatewaysTable() {
  const t = useTranslations("hardware.mesh");
  const gateways = useGroundStationStore((s) => s.mesh.gateways);
  const selected = useGroundStationStore((s) => s.mesh.selectedGateway);
  const pinMeshGateway = useGroundStationStore((s) => s.pinMeshGateway);
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);

  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  /** A failure is the store's to show; a declined armed prompt sent nothing. */
  const prefer = async (update: MeshGatewayPreferenceUpdate) => {
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    try {
      await withArmedOverride((force) => pinMeshGateway(api, update, { force }));
    } catch (err) {
      if (!(err instanceof AgentArmedRefusal)) throw err;
    }
  };
  const onPin = (mac: string) => prefer({ mode: "pinned", pinned_mac: mac });
  const onAuto = () => prefer({ mode: "auto" });

  const moveFocus = (from: number, delta: number) => {
    const next = from + delta;
    if (next < 0 || next >= gateways.length) return;
    rowRefs.current[next]?.focus();
  };

  const onRowKeyDown = (idx: number, mac: string, isSelected: boolean) => (
    e: React.KeyboardEvent<HTMLTableRowElement>,
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(idx, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(idx, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      rowRefs.current[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      rowRefs.current[gateways.length - 1]?.focus();
    } else if ((e.key === "Enter" || e.key === " ") && !isSelected) {
      e.preventDefault();
      void onPin(mac);
    }
  };

  if (gateways.length === 0) {
    return <Card title={t("gateways")} state="empty" emptyText={t("noGateways")} />;
  }

  return (
    <Card
      title={`${t("gateways")} (${gateways.length})`}
      help={t("pinHint")}
      trailing={
        <Button size="sm" variant="secondary" onClick={onAuto}>
          {t("autoPick")}
        </Button>
      }
      padding={false}
      bodyClassName="pt-1.5"
    >
      <div className="overflow-x-auto">
      <table
        role="table"
        aria-label={t("gatewaysAriaLabel")}
        className="w-full text-xs"
      >
        <thead>
          <tr className="text-2xs text-text-tertiary">
            <th scope="col" className="px-3 py-1.5 font-medium text-left">{t("colGateway")}</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">{t("colUp")}</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">{t("colDown")}</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">{t("colTq")}</th>
            <th scope="col" className="px-3 py-1.5 font-medium text-right">{t("colAction")}</th>
          </tr>
        </thead>
        <tbody>
          {gateways.map((gw, idx) => {
            const isSelected = gw.mac === selected;
            return (
              <tr
                key={gw.mac}
                ref={(el) => {
                  rowRefs.current[idx] = el;
                }}
                tabIndex={idx === 0 ? 0 : -1}
                onKeyDown={onRowKeyDown(idx, gw.mac, isSelected)}
                className={
                  isSelected
                    ? "border-t border-border-default bg-accent-primary/5 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-primary"
                    : "border-t border-border-default hover:bg-bg-tertiary/40 focus:outline-none focus:bg-accent-primary/10 focus-visible:ring-1 focus-visible:ring-accent-primary"
                }
              >
                <th scope="row" className="px-3 py-1.5 text-left font-mono text-text-primary">
                  {gw.mac}
                  {isSelected && <span className="block text-2xs whitespace-nowrap text-accent-primary">{t("selected")}</span>}
                </th>
                <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap text-text-secondary">
                  {gw.class_up_kbps} kbps
                </td>
                <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap text-text-secondary">
                  {gw.class_down_kbps} kbps
                </td>
                <td className="px-2 py-1.5 text-right font-mono text-text-primary">{gw.tq}</td>
                <td className="px-3 py-1.5 text-right">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onPin(gw.mac)}
                    aria-label={t("pinGatewayAriaLabel", { mac: gw.mac })}
                    disabled={isSelected}
                  >
                    {t("pinGateway")}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      {armedOverrideDialog}
    </Card>
  );
}
