import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { isDemoMode } from "@/lib/utils";
import { resolveVisionClient } from "@/lib/vision/resolve-vision-client";
import { filterModelsForBoard, type FilteredModel } from "@/lib/vision/model-filter";
import type { VisionClient, VisionModelsResponse } from "@/lib/agent/vision-client";
import { setEngineDetector, uploadEngineModel } from "@/lib/skills/vision-detector-writer";
import { DOWNLOAD_STALL_MS, POLL_INTERVAL_MS, TERMINAL_STATES, type DownloadState } from "./model-picker-labels";

/**
 * State and actions of the model picker: the board-filtered model list, the
 * download pollers, the active-detector write and the custom upload.
 */
export function useModelPicker(
  droneId: string,
  onActiveChange: ((modelId: string) => void) | undefined,
) {
  const t = useTranslations("vision");
  const { toast } = useToast();
  // The arm lock reads the picker's own drone, never whichever drone is
  // selected elsewhere.
  const { isHardBlocked, hardBlockMessage } = useArmedLock(droneId);
  // Reads (the model LIST) resolve against the single ACTIVE agent connection,
  // while writes (set-active / upload) resolve the LAN agent by `droneId` (see
  // `vision-detector-writer`). These coincide because selection drives the
  // active connection to the selected drone — this picker is only ever rendered
  // for the drone whose detail panel is open. INVARIANT: this picker must be
  // rendered only for the active connection's drone; rendering it for some
  // OTHER droneId (a non-selected drone, a future multi-panel view) would read
  // the active drone's models while writing the prop drone's detector. If a
  // multi-drone surface is added, resolve the read client by `droneId` too.
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);

  // Board facts: NPU runtime + TOPS from the capabilities store; the board
  // id / name / SoC / arch from the system store. Both feed the pure filter.
  const npuRuntime = useAgentCapabilitiesStore((s) => s.compute.npu_runtime);
  const npuTops = useAgentCapabilitiesStore((s) => s.compute.npu_tops);
  const boardId = useAgentSystemStore((s) => s.status?.board.model);
  const boardName = useAgentSystemStore((s) => s.status?.board.name);
  const boardSoc = useAgentSystemStore((s) => s.status?.board.soc);
  const boardArch = useAgentSystemStore((s) => s.status?.board.arch);

  // Tagged with the client it was read from: one agent's list never shows as
  // another's.
  const [read, setRead] = useState<{ client: VisionClient; data: VisionModelsResponse } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [settingActive, setSettingActive] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const pollTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const mounted = useRef(true);

  const client: VisionClient | null = useMemo(
    () => resolveVisionClient(agentUrl, apiKey),
    [agentUrl, apiKey],
  );

  // A list read from the previous agent must not land on this one.
  const data = read !== null && read.client === client ? read.data : null;
  const clientRef = useRef(client);
  useEffect(() => {
    clientRef.current = client;
  }, [client]);

  const refresh = useCallback(async () => {
    if (!client) {
      setError(t("noAgent"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await client.listModels();
      if (clientRef.current === client) setRead({ client, data: res });
    } catch (err) {
      if (clientRef.current === client) setError(err instanceof Error ? err.message : t("listFailed"));
    } finally {
      if (clientRef.current === client) setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Tear down in-flight pollers on unmount.
  useEffect(() => {
    const timers = pollTimers.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const id of Object.values(timers)) clearTimeout(id);
    };
  }, []);

  const models = useMemo<FilteredModel[]>(() => {
    if (!data) return [];
    return filterModelsForBoard(data, {
      soc: boardSoc,
      boardId,
      boardName,
      arch: boardArch,
      npuRuntime,
      npuTops,
    });
  }, [data, boardSoc, boardId, boardName, boardArch, npuRuntime, npuTops]);

  const startDownload = useCallback(
    async (modelId: string) => {
      if (!client) {
        toast(t("noAgent"), "warning");
        return;
      }
      setDownloads((d) => ({
        ...d,
        [modelId]: { state: "downloading", percent: 0 },
      }));
      try {
        const result = await client.download(modelId);
        if (result.status === "error") {
          setDownloads((d) => ({
            ...d,
            [modelId]: { state: "failed", percent: 0 },
          }));
          toast(result.message || t("downloadFailed"), "error");
          return;
        }
      } catch (err) {
        setDownloads((d) => ({
          ...d,
          [modelId]: { state: "failed", percent: 0 },
        }));
        toast(err instanceof Error ? err.message : t("downloadFailed"), "error");
        return;
      }

      clearTimeout(pollTimers.current[modelId]);
      const giveUp = () => {
        delete pollTimers.current[modelId];
        setDownloads((d) => ({ ...d, [modelId]: { state: "failed", percent: d[modelId]?.percent ?? 0 } }));
        toast(t("downloadStalled", { id: modelId }), "error");
      };
      let percent = -1;
      let movedAt = Date.now();
      const poll = async () => {
        // The agent changed: this download is no longer the shown one's.
        if (clientRef.current !== client) return;
        try {
          const status = await client.modelStatus(modelId);
          const dl = status.download;
          const state = status.installed ? "completed" : (dl?.state ?? "downloading");
          if (clientRef.current !== client || !mounted.current) return;
          setDownloads((d) => ({ ...d, [modelId]: { state, percent: dl?.percent ?? 0 } }));
          if (TERMINAL_STATES.has(state)) {
            delete pollTimers.current[modelId];
            if (state === "completed") {
              toast(t("downloadComplete", { id: modelId }), "success");
              refresh();
            } else {
              // Idle is an agent that restarted and forgot the download.
              toast(dl?.error || t("downloadFailed"), "error");
            }
            return;
          }
          if ((dl?.percent ?? 0) !== percent) {
            percent = dl?.percent ?? 0;
            movedAt = Date.now();
          }
        } catch {
          // One failed read is not a failed download; the limit below decides.
        }
        if (!mounted.current) return;
        if (Date.now() - movedAt >= DOWNLOAD_STALL_MS) giveUp();
        else pollTimers.current[modelId] = setTimeout(poll, POLL_INTERVAL_MS);
      };
      pollTimers.current[modelId] = setTimeout(poll, POLL_INTERVAL_MS);
    },
    [client, refresh, t, toast],
  );

  const setActive = useCallback(
    async (modelId: string) => {
      // An engine-wide detector swap restarts the vision service: every
      // vision consumer (Follow-Me, obstacle, plugins) loses detections for
      // the restart. Refused while armed.
      if (isHardBlocked) {
        toast(hardBlockMessage, "warning");
        return;
      }
      setSettingActive(modelId);
      try {
        if (isDemoMode()) {
          // Demo path: the mock client mutates its own active state.
          if (client) {
            const res = await client.setActiveDetector(modelId);
            if (res.status !== "ok") throw new Error(res.message || t("setActiveFailed"));
          }
        } else {
          const ok = await setEngineDetector({ droneId, modelId });
          if (!ok) {
            toast(t("setActiveNoAgent"), "warning");
            setSettingActive(null);
            return;
          }
        }
        toast(t("setActiveDone", { id: modelId }), "success");
        onActiveChange?.(modelId);
        // Optimistically reflect the new active model, then reconcile.
        setRead((r) => (r ? { ...r, data: { ...r.data, active: modelId } } : r));
        refresh();
      } catch (err) {
        toast(err instanceof Error ? err.message : t("setActiveFailed"), "error");
      } finally {
        setSettingActive(null);
      }
    },
    [client, droneId, hardBlockMessage, isHardBlocked, onActiveChange, refresh, t, toast],
  );

  const handleUpload = useCallback(
    async (file: File, meta: Parameters<VisionClient["uploadModel"]>[1]) => {
      if (isDemoMode() && client) {
        return client.uploadModel(file, meta);
      }
      const res = await uploadEngineModel({ droneId, file, meta });
      if (res === null) {
        return {
          status: "error" as const,
          message: t("setActiveNoAgent"),
        };
      }
      return {
        status: "ok" as const,
        message: t("uploadDone"),
        modelId: res.modelId ?? undefined,
        verified: res.verified,
      };
    },
    [client, droneId, t],
  );

  return {
    isHardBlocked,
    hardBlockMessage,
    data,
    loading,
    error,
    downloads,
    settingActive,
    uploadOpen,
    setUploadOpen,
    models,
    refresh,
    startDownload,
    setActive,
    handleUpload,
  };
}
