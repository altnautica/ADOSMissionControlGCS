"use client";

/**
 * @module PeripheralsTab
 * @description Command-tab home for the Peripheral Manager. Lists
 * registered peripheral plugins reported by the agent. When no
 * plugins are registered the backend returns {peripherals: [],
 * count: 0} and we render an empty state.
 * @license GPL-3.0-only
 */

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Plug, RefreshCw } from "lucide-react";
import { Page } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { NO_VALUE, StatRow } from "@/components/ui/stat";
import { cn } from "@/lib/utils";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import type { PeripheralDetail, PeripheralSummary } from "@/lib/api/ground-station-api";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { PluginHardwarePanels } from "@/components/command/system/PluginHardwarePanels";
import { NodeEmptyState } from "../NodeEmptyState";
import { useGroundStationPoll } from "../ground-station/use-gs-poll";

const POLL_INTERVAL_MS = 5000;
const RESCAN_TIMEOUT_MS = 10_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`request timed out after ${ms}ms`)),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export interface PeripheralsTabProps {
  /** The node this tab is rendered for; its reads go to this node's own
   * connection, never the (lagging) focused one. */
  nodeDeviceId: string | null;
}

export function PeripheralsTab({ nodeDeviceId }: PeripheralsTabProps) {
  const t = useTranslations("hardware");

  const direct = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  const agentClient = direct?.client ?? null;

  const peripherals = useGroundStationStore((s) => s.peripherals);
  const loadPeripherals = useGroundStationStore((s) => s.loadPeripherals);
  const loadPeripheralDetail = useGroundStationStore(
    (s) => s.loadPeripheralDetail,
  );

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [rescanError, setRescanError] = useState<string | null>(null);

  const onRescan = async () => {
    if (rescanning) return;
    setRescanning(true);
    setRescanError(null);
    try {
      // Nudge the agent's hardware-bus rescan first, then refresh the
      // plugin-manager view so the user gets an immediate update instead
      // of waiting on the 5s poll.
      if (agentClient) {
        try {
          await withTimeout(agentClient.scanPeripherals(), RESCAN_TIMEOUT_MS);
        } catch (err) {
          // Hardware-bus rescan is best-effort; don't fail the whole
          // action if only the v0 endpoint trips.
          console.warn("scanPeripherals failed:", err);
        }
      }
      const client = groundStationApiFromAgent(agentUrl, apiKey);
      if (client) {
        await withTimeout(loadPeripherals(client), RESCAN_TIMEOUT_MS);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      setRescanError(msg);
    } finally {
      setRescanning(false);
    }
  };

  // Self-scheduling with backoff; see `use-gs-poll`.
  useGroundStationPoll(agentUrl, apiKey, POLL_INTERVAL_MS, loadPeripherals);

  const onToggleRow = (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client) return;
    void loadPeripheralDetail(client, id);
  };

  const noDirect = direct === null;
  // Without this node's own connection the store's list may be another node's.
  const owned = !noDirect && peripherals.loadedFrom === (groundStationApiFromAgent(agentUrl, apiKey)?.baseUrl ?? null);
  const rows = useMemo(() => (owned ? peripherals.list : []), [owned, peripherals.list]);

  return (
    <Page
      variant="wide"
      title={t("peripherals.title")}
      help={t("peripherals.description")}
      actions={
        !noDirect && (
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} className={rescanning ? "animate-spin" : undefined} />}
            onClick={onRescan}
            disabled={rescanning}
          >
            {rescanning ? t("common.scanning") : t("common.rescan")}
          </Button>
        )
      }
    >
      {peripherals.error && !noDirect && (
        <p role="alert" className="rounded-lg bg-status-error/10 px-3 py-2 text-xs text-status-error">
          {peripherals.error}
        </p>
      )}
      {rescanError && (
        <p role="status" className="rounded-lg bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          {t("common.rescanFailed", { error: rescanError })}
        </p>
      )}

      {noDirect ? (
        <LinkUpPlaceholder variant="loading" />
      ) : rows.length === 0 ? (
        // A list that could not be read is not an empty one.
        !peripherals.error && <NodeEmptyState icon={Plug} title={t("peripherals.emptyState")} body={t("peripherals.emptyBody")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-default bg-bg-secondary">
          <table className="w-full text-xs">
            <thead className="text-left text-2xs text-text-tertiary">
              <tr>
                <th className="px-3 py-2 font-medium">{t("peripherals.name")}</th>
                <th className="px-3 py-2 font-medium">{t("peripherals.transport")}</th>
                <th className="px-3 py-2 font-medium">{t("peripherals.connected")}</th>
                <th className="px-3 py-2 font-medium">{t("peripherals.capabilities")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <PeripheralRow
                  key={p.id}
                  summary={p}
                  isOpen={expandedId === p.id}
                  detail={peripherals.detail[p.id]}
                  onToggle={() => onToggleRow(p.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* A GCS-level plugin's hardware panels render here too, below the
          agent-declared peripherals. */}
      <PluginHardwarePanels />
    </Page>
  );
}

interface RowProps {
  summary: PeripheralSummary;
  isOpen: boolean;
  detail: PeripheralDetail | undefined;
  onToggle: () => void;
}

function PeripheralRow({ summary, isOpen, detail, onToggle }: RowProps) {
  const t = useTranslations("command.peripheralsTab");
  const detailId = useId();
  return (
    <>
      <tr className="border-t border-border-default">
        <td className="px-3 py-1.5">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? detailId : undefined}
            onClick={onToggle}
            className="flex items-center gap-1.5 rounded-sm text-text-primary hover:text-accent-primary focus-ring"
          >
            <ChevronRight
              size={12}
              aria-hidden
              className={cn("shrink-0 transition-transform duration-press ease-out", isOpen && "rotate-90")}
            />
            {summary.display_name}
          </button>
        </td>
        <td className="px-3 py-1.5 text-text-secondary">{summary.transport}</td>
        <td className={cn("px-3 py-1.5", summary.connected ? "text-text-primary" : "text-text-tertiary")}>
          {summary.connected ? t("yes") : t("no")}
        </td>
        <td className="px-3 py-1.5 text-text-secondary">{summary.capabilities.join(", ") || NO_VALUE}</td>
      </tr>
      {isOpen && (
        <tr id={detailId}>
          <td colSpan={4} className="px-3 pb-3">
            <div className="rounded-md bg-bg-tertiary/50 px-2.5 py-1.5">
              {detail ? (
                <>
                  <StatRow label={t("id")} value={detail.id} />
                  {detail.match && <StatRow label={t("match")} value={JSON.stringify(detail.match)} />}
                  <StatRow
                    text
                    label={t("actions")}
                    value={detail.actions.map((a) => a.display_name).join(", ")}
                  />
                </>
              ) : (
                <p className="text-xs text-text-tertiary">{t("loading")}</p>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
