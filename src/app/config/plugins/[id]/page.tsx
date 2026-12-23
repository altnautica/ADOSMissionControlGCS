"use client";

/**
 * Plugin detail: `/config/plugins/<pluginId>?device=<deviceId>`. Everything
 * on the page comes from that node's agent (`GET /api/plugins/{id}`), and
 * grants, revokes and removal go to the same node.
 */

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, Trash2 } from "lucide-react";

import { CardPairs } from "@/components/command/nodes/CardPairs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Page } from "@/components/ui/page";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { PluginAgentError, type PluginAgentClient } from "@/lib/agent/plugin-client";
import type { PluginAgentManifestDetail } from "@/lib/agent/plugin-client-types";
import { PluginSettingsSections } from "@/components/plugins/PluginSettingsSections";
import { pluginClientForReach, resolveNodeAgentReach } from "@/lib/plugins/node-agent-reach";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

type LoadState = { kind: "loading" | "ready" | "missing" | "unreachable" } | { kind: "failed"; reason: string };

export default function PluginDetailPage() {
  const params = useParams<{ id: string }>();
  const pluginId = params?.id ? decodeURIComponent(params.id) : undefined;
  const search = useSearchParams();
  const deviceId = search?.get("device") ?? null;
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const t = useTranslations("plugins");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const router = useRouter();

  // Whichever way this browser reaches the node, focused or not. The two
  // stores hold what the reach is resolved from.
  const pairing = useLocalNodesStore((s) => s.nodes.find((n) => n.deviceId === deviceId));
  const via = useNodeRegistryStore((s) => (deviceId ? s.nodes[nodeIdForDevice(deviceId)]?.presence.reachedVia : undefined));
  const client = useMemo(() => {
    const reach = deviceId ? resolveNodeAgentReach(deviceId) : null;
    return reach ? pluginClientForReach(reach) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `resolveNodeAgentReach` reads both stores itself.
  }, [deviceId, pairing, via]);
  const [detail, setDetail] = useState<PluginAgentManifestDetail | null>(null);
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  const load = useCallback(async () => {
    if (!client || !pluginId) {
      setState({ kind: pluginId ? "unreachable" : "missing" });
      return;
    }
    setState((was) => (was.kind === "ready" ? was : { kind: "loading" }));
    try {
      setDetail(await client.get(pluginId));
      setState({ kind: "ready" });
    } catch (err) {
      if (err instanceof PluginAgentError) {
        setState(err.kind === "not_found" ? { kind: "missing" } : { kind: "failed", reason: err.message });
      } else setState({ kind: "unreachable" });
    }
  }, [client, pluginId]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (action: (c: PluginAgentClient) => Promise<unknown>): Promise<boolean> => {
    if (!client) {
      toast(t("needsNodeAgent"), "error");
      return false;
    }
    try {
      await action(client);
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
      return false;
    }
  };

  const back = (
    <Link
      href="/config/plugins"
      className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-ui text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
    >
      <ArrowLeft size={14} aria-hidden /> {t("detail.back")}
    </Link>
  );

  if (state.kind !== "ready" || !detail || !pluginId) {
    const text =
      state.kind === "failed"
        ? t("detail.readFailed", { reason: state.reason })
        : t(state.kind === "missing" ? "detail.notFound" : state.kind === "unreachable" ? "detail.unreachable" : "detail.loading");
    return (
      <Page variant="wide" title={pluginId} actions={back}>
        <p className="text-ui text-text-secondary" role="status">{text}</p>
        {(state.kind === "failed" || state.kind === "unreachable") && (
          <Button variant="secondary" size="sm" className="self-start" onClick={() => void load()}>
            {tCommon("retry")}
          </Button>
        )}
      </Page>
    );
  }

  const { install, manifest } = detail;
  const when = (at: number) => new Date(at).toLocaleString();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Page
        variant="wide"
        title={manifest.name}
        actions={
          <>
            {back}
            <Button variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={() => setConfirmRemove(true)}>
              {t("removeConfirmAction")}
            </Button>
          </>
        }
      >
        <CardPairs>
          <Card title={t("detail.tab.overview")}>
            <StatRow label={t("detail.field.status")} value={install.status} text className="capitalize" />
            {install.failure_reason && (
              <StatRow label={t("detail.field.failureReason")} value={install.failure_reason} tone="error" />
            )}
            <StatRow label={t("detail.field.version")} value={install.version} />
            <StatRow label={t("detail.field.id")} value={install.plugin_id} />
            <StatRow label={t("detail.field.source")} value={install.source} text className="capitalize" />
            {install.signer_id && <StatRow label={t("detail.field.signer")} value={install.signer_id} />}
            <StatRow label={t("detail.field.halves")} value={manifest.halves.join(", ")} text className="capitalize" />
            <StatRow label={t("detail.field.installed")} value={when(install.installed_at)} text />
            {install.enabled_at && <StatRow label={t("detail.field.enabled")} value={when(install.enabled_at)} text />}
            <StatRow label={t("detail.field.manifestHash")} value={`${install.manifest_hash.slice(0, 16)}…`} />
          </Card>

          <Card
            title={t("detail.tab.permissions")}
            state={manifest.permissions.length === 0 ? "empty" : "ready"}
            emptyText={t("detail.noPermissions")}
          >
            <ul className="flex flex-col gap-1.5">
              {manifest.permissions.map((perm) => {
                const granted = install.permissions[perm.id]?.granted ?? false;
                return (
                  <li
                    key={perm.id}
                    className="flex items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <code className="font-mono text-xs break-all text-text-primary">{perm.id}</code>
                      {perm.required && <Badge>{t("detail.required")}</Badge>}
                    </div>
                    <Button
                      variant={granted ? "secondary" : "primary"}
                      size="sm"
                      onClick={async () => {
                        if (granted) {
                          setPendingRevoke(perm.id);
                        } else if (await apply((c) => c.grant(install.plugin_id, perm.id))) {
                          await load();
                        }
                      }}
                    >
                      {granted ? t("revokePermission") : t("detail.grant")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </CardPairs>

        <PluginSettingsSections deviceId={deviceId} pluginId={install.plugin_id} contributes={manifest.gcs?.contributes} />
      </Page>

      <ConfirmDialog
        open={!!pendingRevoke}
        title={t("revokeConfirmTitle")}
        message={t("revokeConfirmMessage", { permission: pendingRevoke ?? "" })}
        variant="danger"
        confirmLabel={t("revokePermission")}
        onConfirm={async () => {
          if (!pendingRevoke) return;
          const permissionId = pendingRevoke;
          setPendingRevoke(null);
          if (await apply((c) => c.revoke(install.plugin_id, permissionId))) {
            toast(t("revokeSuccess"), "success");
            await load();
          }
        }}
        onCancel={() => setPendingRevoke(null)}
      />

      <ConfirmDialog
        open={confirmRemove}
        title={t("removeConfirmTitle")}
        message={t("removeConfirmMessage", { name: manifest.name })}
        variant="danger"
        confirmLabel={t("removeConfirmAction")}
        onConfirm={async () => {
          setConfirmRemove(false);
          if (await apply((c) => c.remove(install.plugin_id))) router.push("/config/plugins");
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}
