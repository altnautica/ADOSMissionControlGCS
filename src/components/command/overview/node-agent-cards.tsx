"use client";

/**
 * @module overview/node-agent-cards
 * @description The status, service and log cards every node with an agent
 * shows, bound to the attached agent's store, and the read that fills them.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import type { NodeProfile } from "@/lib/nodes/node-profile";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { AgentStatusCard } from "../shared/AgentStatusCard";
import { LogViewer } from "../shared/LogViewer";
import { ServiceTable } from "../shared/ServiceTable";

/** Read services, resources and logs once the attached agent answers.
 * `enabled` is false on a page whose node is not the attached one. */
export function useAgentSystemReads(enabled: boolean): void {
  const connected = useAgentConnectionStore((s) => s.connected) && enabled;
  const fetchServices = useAgentSystemStore((s) => s.fetchServices);
  const fetchResources = useAgentSystemStore((s) => s.fetchResources);
  const fetchLogs = useAgentSystemStore((s) => s.fetchLogs);
  useEffect(() => {
    if (!connected) return;
    void fetchServices();
    void fetchResources();
    void fetchLogs();
  }, [connected, fetchServices, fetchResources, fetchLogs]);
}

/** On the page before the first status arrives, so nothing moves when it does. */
export function NodeAgentStatus({ profile }: { profile: NodeProfile }) {
  const t = useTranslations("agent");
  const status = useAgentSystemStore((s) => s.status);
  if (status === null) return <Card title={t("status")} state="loading" />;
  return <AgentStatusCard status={status} profile={profile} />;
}

export function NodeServices() {
  const services = useAgentSystemStore((s) => s.services);
  const restartService = useAgentSystemStore((s) => s.restartService);
  const restartAll = useAgentSystemStore((s) => s.restartAll);
  return <ServiceTable services={services} onRestart={restartService} onRestartAll={restartAll} />;
}

export function NodeLogs() {
  const logs = useAgentSystemStore((s) => s.logs);
  const fetchLogs = useAgentSystemStore((s) => s.fetchLogs);
  return <LogViewer logs={logs} onRefresh={fetchLogs} />;
}
