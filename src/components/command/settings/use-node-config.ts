"use client";

/**
 * @module command/settings/use-node-config
 * @description Loads ONE node's agent configuration (`GET /api/config`) and
 * exposes a per-key writer (`PUT /api/config`) that re-reads the config after a
 * write so the UI confirms the round-trip.
 *
 * The node is a PARAMETER, never ambient state. `agent-connection-store` holds
 * a single client for the focused node, and focus lags the rendered surface (it
 * is applied asynchronously after render, a failed connect leaves the previous
 * node's client attached, and a node with no LAN credentials never replaces
 * it) — so resolving the transport from the store would let a settings page
 * render node A's document under node B's name and write node B's toggle to
 * node A. The caller passes the node's device id; the attached client is used
 * only when it serves exactly that node (`directClientForNode`), and the
 * loaded document is dropped the moment the identity changes.
 *
 * Transport comes from the shared config-access resolution: the direct agent
 * client when one is attached for THIS node (local-first, zero cloud
 * round-trip), else the server-side `/api/lan-pair/config` proxy when a pairing
 * record names a LAN host (this is what makes the surface writable in cloud
 * mode), else — for a drone reached only through a ground station's WFB relay —
 * that ground station's relay-proxy over the same server-side proxy. The
 * surface degrades to read-only only when there is genuinely no path.
 *
 * The relay reach is likewise a parameter: it depends on per-node fleet data
 * (`reachedVia`, and whether the relaying ground node is LAN-paired here) that
 * this hook has no clean access to, while the caller already carries it on
 * `SurfaceContext`.
 *
 * The node's config schema is read once beside the document: it says what each
 * setting takes and which of them wait for a restart, and every write notes
 * the restarts it left owing.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { isDemoMode } from "@/lib/utils";
import {
  configAccessFrom,
  directClientForNode,
  getConfigSchemaViaAccess,
  getConfigViaAccess,
  resolveConfigProxyTarget,
  type ConfigAccess,
} from "@/lib/agent/config-access";
import { writeConfigChanges } from "@/lib/agent/config-batch";
import { flattenConfigSchema, type ConfigSchema } from "@/lib/agent/config-schema";
import type { ConfigChange } from "@/lib/agent/config-write";
import {
  AgentHttpError,
  AgentWriteRefusal,
  describeAgentError,
  type ArmedOverrideOptions,
} from "@/lib/agent/agent-client/transport";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import { useStableRelayReach } from "@/hooks/use-stable-relay-reach";
import { usePendingRestartStore } from "./pending-restart-store";

/** Read a dot-separated path (e.g. `network.hotspot.enabled`) out of a nested
 * config object. Returns `undefined` when any segment is missing, so a surface
 * can render "not set" honestly rather than a fabricated default. */
export function readConfigPath(
  config: Record<string, unknown> | null,
  path: string,
): unknown {
  if (!config) return undefined;
  let cursor: unknown = config;
  for (const segment of path.split(".")) {
    if (
      cursor &&
      typeof cursor === "object" &&
      segment in (cursor as Record<string, unknown>)
    ) {
      cursor = (cursor as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return cursor;
}

/** Write one dot-path key. Resolves true when the node's config was read back
 * after the write, false when the write landed but the read-back failed. */
export type SetConfigValue = (
  key: string,
  value: string,
  opts?: ArmedOverrideOptions,
) => Promise<boolean>;

/** What a save of several keys came to. */
export interface SavedConfig {
  /** The keys the node stored. */
  landed: string[];
  /** Why the rest did not land; null when all did. */
  failure: unknown;
  /** What the node could not apply of the stored values; null when all took. */
  notApplied: string | null;
  /** The stored values were read back from the node. */
  readBack: boolean;
}

/** Write several dot-path keys as one save. Rejects only when the vehicle is
 * armed and the override is not set. */
export type SetConfigValues = (
  changes: readonly ConfigChange[],
  opts?: ArmedOverrideOptions,
) => Promise<SavedConfig>;

export interface NodeConfig {
  /** The redacted config object from the agent, or null before it loads /
   * when no transport reaches the node. A failed background re-read keeps the
   * last good document (and reports the failure in `error`), so one transient
   * miss never blanks every field mid-edit. */
  config: Record<string, unknown> | null;
  loading: boolean;
  /** True only when no transport reaches the node (no direct client, no
   * proxy-reachable pairing record, AND no ground-station relay reach) —
   * controls are disabled with the no-path reason. A cloud session with a
   * stored LAN pairing stays writable through the proxy, and a relayed drone
   * stays writable through its ground station's relay-proxy. */
  readOnly: boolean;
  /** Which transport resolved: direct client, server-side LAN proxy, the
   * ground station's relay-proxy, or none. Surfaced so a page can tell the
   * operator which lane it is on rather than implying a direct LAN
   * connection. */
  accessMode: ConfigAccess["mode"];
  /** The newest read's failure, or null once a read succeeds. Independent of
   * `config`: a failed re-read over a loaded document sets this and leaves
   * the document in place. */
  error: string | null;
  /** Re-read the document; false when the read failed. */
  refresh: () => Promise<boolean>;
  /** Write a single dot-path key. Throws with the agent's error message when
   * the agent rejects the value, and when it could not write its config file
   * (`persisted: false`), naming the node's reason. Also throws, after the
   * read-back, when the value is stored but the node could not apply it. */
  setValue: SetConfigValue;
  setValues: SetConfigValues;
  /** What each key takes, or null until (or unless) the node says. */
  schema: ConfigSchema | null;
}

/**
 * @param nodeDeviceId The device id of the node this surface is rendered for
 *   (`ctx.agentDeviceId ?? ctx.relayReach?.peerDeviceId ?? null`). Required,
 *   not optional: a node-less call would resolve the ambient transport, which
 *   is the defect this parameter exists to close.
 * @param relayReach The ground station's relay-proxy reach for a WFB-relayed
 *   drone, when it has one.
 */
export function useNodeConfig(
  nodeDeviceId: string | null,
  relayReach?: RelayReach | null,
): NodeConfig {
  const t = useTranslations("nodeSettings");
  const storeClient = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  // Subscribed (not read imperatively) so a pair/unpair mid-session
  // re-resolves the transport without a remount.
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schema, setSchema] = useState<{ of: ConfigAccess; leaves: ConfigSchema } | null>(null);

  // `resolveRelayReach` mints a fresh object on every call, so callers pass an
  // identity-unstable value. Depending on the object would make `access` — and
  // therefore `refresh` — new every render, and the `refresh` effect would
  // re-fetch the config in a loop. The shared hook re-keys it on its three
  // fields, so the caller can pass `ctx.relayReach` straight in with no memo.
  const reach = useStableRelayReach(relayReach);

  // The attached client serves the focused node only, so it carries this
  // surface's write ONLY when the focused node IS this node.
  //
  // DEMO-MODE BRANCH (gated on isDemoMode, real fleets unaffected): the demo
  // attaches one MockAgentClient over a shared mock config document and never
  // sets a focused device id, so the identity gate would drop every simulated
  // node to the (unreachable) proxy lane.
  const client = isDemoMode()
    ? storeClient
    : directClientForNode(storeClient, attachedDeviceId, nodeDeviceId);

  // Key the transport on the proxy target's strings, not on the pairing
  // arrays: both stores replace their arrays on every presence stamp and every
  // cloud-sync update, and a memo keyed on the arrays re-fetched the whole
  // config (across the aux radio, for a relayed drone) on each one.
  const proxyTarget = resolveConfigProxyTarget(nodeDeviceId, { localNodes });
  const proxyHost = proxyTarget?.host ?? null;
  const proxyApiKey = proxyTarget?.apiKey ?? null;
  const access = useMemo(
    () =>
      configAccessFrom(
        client,
        proxyHost === null ? null : { host: proxyHost, apiKey: proxyApiKey },
        reach,
      ),
    [client, proxyHost, proxyApiKey, reach],
  );
  const readOnly = access.mode === "none";

  // Reads race: a relayed node's GET can take seconds while the next node's
  // LAN GET lands first. Every read takes a sequence number, and only the
  // newest read for the transport this surface currently uses may touch the
  // document, the error or the loading flag. `accessRef` is declared before
  // the refresh effect so it already names the new transport when that effect
  // starts the new read.
  const accessRef = useRef(access);
  const readSeq = useRef(0);
  useEffect(() => {
    accessRef.current = access;
  }, [access]);

  // A document belongs to the node it was read from. Drop it the instant the
  // identity changes so a stale config can never render — or be written back —
  // under a new node's name. The refresh effect below re-reads immediately;
  // this only guarantees nothing of node A survives the gap.
  useEffect(() => {
    setConfig(null);
    setError(null);
  }, [nodeDeviceId]);

  const refresh = useCallback(async () => {
    // A read for a transport this surface no longer uses (a write's read-back
    // finishing after the node changed) must neither run nor supersede the
    // current node's read.
    if (accessRef.current !== access) return true;
    const seq = ++readSeq.current;
    const isCurrent = () =>
      seq === readSeq.current && accessRef.current === access;
    if (access.mode === "none") {
      setConfig(null);
      setLoading(false);
      return false;
    }
    setLoading(true);
    try {
      const cfg = await getConfigViaAccess(access);
      if (isCurrent()) {
        setConfig(cfg);
        setError(null);
      }
      return true;
    } catch (err) {
      // The document on screen is still this node's last good read (a node
      // switch cleared it above), so keep it and report the failure beside
      // it rather than blanking every field over one transient miss.
      if (isCurrent()) {
        setError(
          err instanceof Error && !(err instanceof AgentHttpError)
            ? err.message
            : describeAgentError(err, t("loadFailed")),
        );
      }
      return false;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [access, t]);

  // `nodeDeviceId` is listed so a node switch re-reads even when both nodes
  // resolve the same transport (the demo's one shared mock client).
  useEffect(() => {
    void refresh();
  }, [refresh, nodeDeviceId]);

  // Asked again after a document read while it is missing: a node that was
  // restarting must not leave its settings without ranges and marks.
  const leaves = schema?.of === access ? schema.leaves : null;
  const wantsSchema = config !== null && leaves === null;
  useEffect(() => {
    if (!wantsSchema) return;
    let current = true;
    getConfigSchemaViaAccess(access)
      .then((document) => {
        const read = flattenConfigSchema(document);
        if (current && read.size > 0) setSchema({ of: access, leaves: read });
      })
      .catch(() => {
        // The settings stay editable: the node checks every value itself.
      });
    return () => {
      current = false;
    };
  }, [access, wantsSchema, config]);

  const setValues = useCallback<SetConfigValues>(
    async (changes, opts) => {
      const { landed, failure, radioRestartPending, notApplied } = await writeConfigChanges(access, changes, opts);
      if (nodeDeviceId !== null) {
        usePendingRestartStore.getState().note(nodeDeviceId, leaves, landed, radioRestartPending);
      }
      // Re-read so the fields show what the node stored, not an optimistic
      // guess, over the proxy exactly as over the direct client. `refresh`
      // skips it when the surface has moved to another node meanwhile, so this
      // node's answer never lands on the next node's page.
      return { landed, failure, notApplied, readBack: landed.length > 0 && (await refresh()) };
    },
    [access, refresh, leaves, nodeDeviceId],
  );

  const setValue = useCallback<SetConfigValue>(
    async (key, value, opts) => {
      const saved = await setValues([{ key, value }], opts);
      if (saved.failure !== null) throw saved.failure;
      if (saved.notApplied !== null) {
        throw new AgentWriteRefusal(t("savedNotApplied", { reason: saved.notApplied }));
      }
      return saved.readBack;
    },
    [setValues, t],
  );

  return {
    config,
    loading,
    readOnly,
    accessMode: access.mode,
    error,
    refresh,
    setValue,
    setValues,
    schema: leaves,
  };
}
