"use client";

/**
 * @module command/settings/RestartBanner
 * @description Says that saved settings wait for a restart, names the services
 * and restarts them. A setting can name a service for each kind of node, so
 * only the ones this node lists are restarted. Restarting is blocked while the
 * vehicle may be armed, because most of these services carry a link. Somebody's
 * own computer is never restarted from here: the banner asks them to do it.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import type { AgentClient } from "@/lib/agent/client";
import { usePendingRestartStore, type PendingRestart } from "./pending-restart-store";
import { useNodeArmed } from "./use-node-armed";
import { useNodeDirectAgent } from "./use-node-direct-agent";
import { useNodeHostKind } from "./use-node-host";

const UNIT_PREFIX = /^ados-/;

export function RestartBanner({ nodeId, nodeDeviceId }: { nodeId: string; nodeDeviceId: string | null }) {
  const pending = usePendingRestartStore((s) => (nodeDeviceId ? s.byNode[nodeDeviceId] : undefined));
  if (!pending || nodeDeviceId === null) return null;
  return <Banner nodeId={nodeId} nodeDeviceId={nodeDeviceId} pending={pending} />;
}

/** The services this node runs, or null until it has said. */
function useServiceNames(client: AgentClient | null): ReadonlySet<string> | null {
  const [read, setRead] = useState<{ of: AgentClient; names: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    client
      .getServices()
      .then((services) => {
        // A node that cannot read its services answers with none.
        if (!current || services.length === 0) return;
        setRead({ of: client, names: new Set(services.map((s) => s.name.replace(UNIT_PREFIX, ""))) });
      })
      .catch(() => {
        // Unread: the services stay named, with nothing to press.
      });
    return () => {
      current = false;
    };
  }, [client]);
  return read?.of === client ? read.names : null;
}

function Banner({ nodeId, nodeDeviceId, pending }: { nodeId: string; nodeDeviceId: string; pending: PendingRestart }) {
  const t = useTranslations("nodeSettings.restart");
  const format = useFormatter();
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const restarted = usePendingRestartStore((s) => s.restarted);
  const clear = usePendingRestartStore((s) => s.clear);
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const armed = useNodeArmed(nodeId, nodeDeviceId);
  const running = useServiceNames(client);
  const personal = useNodeHostKind(nodeDeviceId) === "personal";
  const [busy, setBusy] = useState(false);
  const [askNode, setAskNode] = useState(false);

  const units = pending.units.map((u) => u.replace(UNIT_PREFIX, "")).filter((u) => running === null || running.has(u));
  // Every named service belongs to another kind of node: nothing here waits.
  const nothing = units.length === 0 && !pending.node && !pending.radio;
  useEffect(() => {
    if (nothing) clear(nodeDeviceId);
  }, [nothing, clear, nodeDeviceId]);
  if (nothing) return null;

  const run = async (restart: (client: AgentClient) => Promise<void>) => {
    if (!client) return;
    setBusy(true);
    try {
      await restart(client);
      clear(nodeDeviceId);
    } catch (err) {
      toast(describeAgentError(err, t("failed")), "error");
    } finally {
      setBusy(false);
    }
  };
  const restartServices = () =>
    run(async (agent) => {
      for (const unit of units) {
        await agent.restartService(unit);
        for (const name of pending.units) if (name.replace(UNIT_PREFIX, "") === unit) restarted(nodeDeviceId, name);
      }
      toast(t("done"), "success");
    });
  const restartNode = () =>
    run(async (agent) => {
      await agent.rebootNode();
      toast(t("nodeRestarting"), "success");
    });

  // A computer that lists no services has none that can be restarted from here.
  const byHand = personal && (pending.node || running === null);
  const canRestart = !byHand && (pending.node || units.length > 0);
  const blocked =
    armed === "armed" ? t("blockedArmed")
    : armed === "unknown" ? t("blockedUnknown")
    : !client ? t("noConnection")
    : !pending.node && running === null ? t("blockedUnlisted")
    : null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs">
      <div className="min-w-60 flex-1 text-text-primary">
        {byHand && <p>{t("byHand")}</p>}
        {canRestart && (
          <p>{pending.node ? t("node") : t("services", { count: units.length, names: format.list(units) })}</p>
        )}
        {pending.radio && <p>{t("radio")}</p>}
        {canRestart && blocked && <p className="mt-0.5 text-status-warning">{blocked}</p>}
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => clear(nodeDeviceId)}>
        {t("dismiss")}
      </Button>
      {canRestart && (
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw size={12} />}
          loading={busy}
          disabled={blocked !== null}
          onClick={() => (pending.node ? setAskNode(true) : void restartServices())}
        >
          {t(pending.node ? "restartNode" : "restartNow")}
        </Button>
      )}
      <ConfirmDialog
        open={askNode}
        variant="danger"
        title={t("nodeConfirmTitle")}
        message={t("nodeConfirmMessage")}
        confirmLabel={t("restartNode")}
        onCancel={() => setAskNode(false)}
        onConfirm={() => {
          setAskNode(false);
          void restartNode();
        }}
      />
    </div>
  );
}
