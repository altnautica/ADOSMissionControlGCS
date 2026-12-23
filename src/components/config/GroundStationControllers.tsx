"use client";

/**
 * @module config/GroundStationControllers
 * @description The controllers plugged into or paired with the ground station:
 * which one flies, its radio setup when it is an RC transmitter, and the paired
 * Bluetooth devices. Renders nothing without a connected agent.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Gamepad2 } from "lucide-react";
import { BluetoothPairModal } from "@/components/hardware/BluetoothPairModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusDot } from "@/components/ui/status-dot";
import { useToast } from "@/components/ui/toast";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentArmedRefusal, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { useGroundStationPoll } from "@/components/command/nodes/ground-station/use-gs-poll";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { RcTransmitterCard } from "./RcTransmitterCard";

const POLL_INTERVAL_MS = 2000;

export function GroundStationControllers() {
  const tk = useTranslations("appPages.configInput");
  const t = useTranslations("status");
  const ti = useTranslations("inputDevices");
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);

  const gamepads = useGroundStationStore((s) => s.gamepads);
  const bluetooth = useGroundStationStore((s) => s.bluetooth);
  const loadGamepads = useGroundStationStore((s) => s.loadGamepads);
  const applyPrimaryGamepad = useGroundStationStore((s) => s.applyPrimaryGamepad);
  const loadPairedBluetooth = useGroundStationStore((s) => s.loadPairedBluetooth);
  const forgetBluetooth = useGroundStationStore((s) => s.forgetBluetooth);

  const { toast } = useToast();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  /** Null when the operator declined to override: nothing was sent. */
  const guarded = async (attempt: (opts: ArmedOverrideOptions) => Promise<boolean>): Promise<boolean | null> => {
    try {
      return await withArmedOverride((force) => attempt({ force }));
    } catch (err) {
      if (err instanceof AgentArmedRefusal) return null;
      throw err;
    }
  };
  const [pairOpen, setPairOpen] = useState(false);
  const [forgetTarget, setForgetTarget] = useState<{ mac: string; name: string } | null>(null);

  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const stationName = useNodeRegistryStore((s) =>
    nodeDeviceId ? s.nodes[nodeIdForDevice(nodeDeviceId)]?.presence.name : undefined,
  );

  useGroundStationPoll(agentUrl, apiKey, POLL_INTERVAL_MS, async (api, live) => {
    await loadGamepads(api);
    if (live()) await loadPairedBluetooth(api);
  });

  const handleSetPrimary = async (deviceId: string) => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client) return;
    const ok = await guarded((opts) => applyPrimaryGamepad(client, deviceId, opts));
    if (ok) toast(tk("primaryControllerUpdated"), "success");
    else if (ok === false) toast(tk("failedToUpdatePrimaryController"), "error");
  };

  const handleForget = async (mac: string, name: string) => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client) {
      toast(tk("forgetFailed", { name }), "error");
      return;
    }
    const ok = await guarded((opts) => forgetBluetooth(client, mac, opts));
    if (ok) toast(tk("forgotDevice", { name }), "info");
    else if (ok === false) toast(tk("forgetFailed", { name }), "error");
  };

  const formatType = (t: string) => {
    if (t === "usb") return "USB";
    if (t === "bluetooth") return "Bluetooth";
    return tk("typeUnknown");
  };

  const formatDeviceType = (name: string, type: string): string => {
    const lower = name.toLowerCase();
    if (lower.includes("hotas") || lower.includes("throttle")) return "HOTAS";
    if (lower.includes("joystick") || lower.includes("stick")) return tk("kindJoystick");
    if (lower.includes("wheel") || lower.includes("racing")) return tk("kindWheel");
    return tk("kindGamepad");
  };

  if (!agentUrl) return null;

  const primary = gamepads.devices.find((d) => d.device_id === gamepads.primary_id);

  return (
    <>
      <Card
        title={stationName ? tk("groundStationTitleNamed", { name: stationName }) : tk("groundStationTitle")}
        help={tk("setAPrimaryControllerTo")}
        bodyClassName="gap-1"
        trailing={
          <Button variant="secondary" size="sm" className="pointer-coarse:min-h-12" onClick={() => setPairOpen(true)}>
            {tk("scanBluetooth")}
          </Button>
        }
      >
        {gamepads.devices.length === 0 ? (
          <div className="m-auto flex flex-col items-center gap-1 py-4 text-center" data-testid="ground-station-controllers-empty">
            <Gamepad2 size={20} className="text-text-tertiary" aria-hidden />
            <p className="text-ui text-text-secondary">{ti("groundStationEmpty")}</p>
            <p className="max-w-xs text-xs text-text-tertiary">{ti("groundStationEmptyHint")}</p>
          </div>
        ) : gamepads.devices.map((dev) => (
          <div key={dev.device_id} className="flex min-h-10 flex-wrap items-center gap-x-3 rounded-md bg-bg-tertiary/50 px-3 py-1">
            <StatusDot status={dev.connected ? "good" : "offline"} label={dev.connected ? t("connected") : t("disconnected")} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui text-text-primary">{dev.name}</span>
              <span className="block text-2xs text-text-tertiary">
                {[dev.family === "rc_transmitter" ? ti("rcTransmitter") : formatDeviceType(dev.name, dev.type), formatType(dev.type)].join(" · ")}
                {" · "}<span className="font-mono">{dev.device_id}</span>
              </span>
            </span>
            {dev === primary ? <Badge variant="info">{tk("primary")}</Badge> : (
              <Button variant="secondary" size="sm" className="pointer-coarse:min-h-12" onClick={() => void handleSetPrimary(dev.device_id)} disabled={!dev.connected}>
                {tk("setAsPrimary")}
              </Button>
            )}
          </div>
        ))}
      </Card>
      <Card
        title={tk("pairedBluetoothDevices")}
        state={bluetooth.paired.length === 0 ? "empty" : "ready"}
        emptyText={tk("noPairedBluetoothDevices")}
        bodyClassName="gap-1"
      >
        {bluetooth.paired.map((dev) => (
          <div key={dev.mac} className="flex min-h-10 items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-3 py-1">
            <span className="min-w-0">
              <span className="block truncate text-ui text-text-primary">{dev.name || tk("typeUnknown")}</span>
              <span className="block font-mono text-2xs text-text-tertiary">{dev.mac}</span>
            </span>
            <Button variant="ghost" size="sm" className="pointer-coarse:min-h-12" onClick={() => setForgetTarget({ mac: dev.mac, name: dev.name || dev.mac })}>
              {tk("forget")}
            </Button>
          </div>
        ))}
      </Card>
      {primary?.family === "rc_transmitter" && <RcTransmitterCard target="station" />}
      <BluetoothPairModal open={pairOpen} onClose={() => setPairOpen(false)} />
      <ConfirmDialog
        open={forgetTarget !== null}
        onCancel={() => setForgetTarget(null)}
        onConfirm={() => {
          const target = forgetTarget;
          setForgetTarget(null);
          if (target) void handleForget(target.mac, target.name);
        }}
        title={tk("forgetTitle", { name: forgetTarget?.name ?? "" })}
        message={tk("forgetMessage")}
        confirmLabel={tk("forget")}
        variant="danger"
      />
      {armedOverrideDialog}
    </>
  );
}
